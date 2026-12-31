import { type SeedModule, yt } from "./types";

export const module6: SeedModule = {
  id: 6,
  slug: "async-event-driven",
  orderIndex: 6,
  title: "Asynchronous Processing & Event-Driven Flows",
  summary:
    "Keep checkout fast. Release expired holds on a schedule, process payment webhooks idempotently, and send confirmation emails and QR tickets through events, @Async and Kafka, all without blocking the API.",
  fileName: "booking/events/BookingEventsConfig.java",
  lesson: {
    problem: `A payment goes through. CineBook now has to confirm the booking, email a QR ticket, award loyalty points and tell the analytics team.

**What the business needs**

- The booking is confirmed as soon as the payment is.
- The customer gets their ticket **once**, and only for a booking that really exists.
- A slow mail server doesn't slow down checkout.
- Seats from abandoned checkouts go back on sale.

**What makes it hard**

- Payment gateways send the same webhook more than once, and sometimes in the wrong order.
- The database, the mail server and Kafka can't share one transaction. Any of them can fail while the others succeed.
- The server can stop between any two lines of code.`,
    naive: `Do everything in order, in one method:

\`\`\`java
@Service
public class PaymentWebhookService {

    @Transactional
    public void handle(PaymentWebhook hook) {
        Booking booking = bookings.findById(hook.bookingId()).orElseThrow();
        booking.setStatus(BookingStatus.CONFIRMED);
        bookings.save(booking);

        mailer.sendTicket(booking);                          // SMTP call
        loyaltyClient.addPoints(booking);                    // HTTP call
        kafka.send("booking-events", booking.getId(), booking);
    }
}
\`\`\`

**Why it looks right:** it reads like the requirements list, and \`@Transactional\` seems to promise that everything succeeds or fails together.`,
    failure: `\`@Transactional\` covers the database and nothing else:

| What goes wrong | Result |
|---|---|
| The commit fails after the email was sent | The customer has a ticket for a booking that doesn't exist |
| The mail server takes 10 seconds | The transaction, its row locks and a database connection stay open for 10 seconds |
| The loyalty service is down | The exception rolls back a **paid** booking |
| The gateway times out and sends the webhook again | A second email and double loyalty points |

The second and fourth rows feed each other: slow mail makes the webhook slow, the gateway gives up waiting and retries, and the retries send even more mail.

\`\`\`diagram
---
title: One slow mail server, two tickets
---
sequenceDiagram
  participant G as Payment gateway
  participant A as Webhook handler
  participant M as Mail server
  G->>A: payment.captured evt_9
  A->>M: send ticket (slow)
  G--xA: timeout, no 200 received
  G->>A: payment.captured evt_9 (retry)
  A->>M: send ticket again
  Note over G,M: The customer gets two tickets
\`\`\`

**Root cause:** work that must be **consistent now** is mixed with work that must happen **eventually**, and the handler assumes each message arrives exactly once.`,
    improved: `Split the work by asking one question: *must this be true the moment we answer the gateway?*

| Failure | Fix |
|---|---|
| Ticket for a booking that was rolled back | \`@TransactionalEventListener(phase = AFTER_COMMIT)\` |
| Slow mail holds locks and connections | \`@Async\`: the webhook returns without waiting |
| A loyalty or mail failure undoes a paid booking | Side effects run outside the booking transaction |
| Duplicate webhooks | A \`processed_webhooks\` row per event id, in the same transaction as the booking |
| Abandoned seats | A scheduled sweeper using \`FOR UPDATE SKIP LOCKED\` |

### A PostgreSQL detail in the duplicate check

It's tempting to insert the event id and catch \`DuplicateKeyException\`. In PostgreSQL, a failed statement **aborts the whole transaction**, so the commit that follows can't succeed even though you caught the exception. The gateway may then see an error and keep retrying. \`INSERT ... ON CONFLICT DO NOTHING\` doesn't fail. It reports 0 rows, and the handler returns normally.

### The gap that's left

If the server stops right after the commit, the in-memory event is lost: the booking is safe, but there's no email and no Kafka message. Closing that gap is your exercise.`,
    tradeoffs: `| Approach | Choose it when | Avoid it when |
|---|---|---|
| **Call it directly** | The caller needs the result, or the step must succeed too | It's slow or optional |
| **After-commit event + \`@Async\`** | Losing one occasionally is acceptable, and it's all in one app | The message must never be lost |
| **Transactional outbox** | The message must be sent eventually, even after a crash | A simple app where a missed email can be resent by hand |
| **Kafka** | Several services need the event, or you need to replay history | One consumer and low volume |
| **RabbitMQ / SQS** | Work queues with retries and per-message routing | You need to replay old events |
| **ShedLock** | A job should run on one instance at a time | The work can be shared. Use \`SKIP LOCKED\` |

### Costs to know about

- **"Exactly once" isn't on offer end to end.** You get at-least-once delivery plus consumers that ignore duplicates.
- **Things are briefly out of step.** The customer may see "Confirmed" a few seconds before the email arrives. Say so in the UI.
- **Failures become quiet.** Background work needs its own metrics, alerts and a place for messages that keep failing.`,
    exercise: {
      brief: `**The task:** build a **transactional outbox**, so a \`BookingConfirmed\` event reaches Kafka even if the server stops right after the commit.

There are two halves: write the event in the same transaction as the booking, then have a relay publish whatever is waiting.`,
      acceptanceCriteria: [
        `If the booking rolls back, no event is ever published.`,
        `If the server stops after the commit, the event is published once it's running again.`,
        `If Kafka is down, events wait and nothing is marked as published.`,
        `Two relay instances don't pick up the same rows at the same time.`,
        `The message key is the booking id, and every message carries an id that consumers can use to spot duplicates.`,
        `You can explain which step makes this at-least-once and not exactly-once.`,
      ],
      starterCode: `// V7__outbox.sql
// create table outbox (
//   id           bigint generated always as identity primary key,
//   booking_id   text not null,
//   type         text not null,
//   payload      text not null,
//   created_at   timestamptz not null default now(),
//   published_at timestamptz
// );
// create index outbox_waiting on outbox (id) where published_at is null;

record OutboxRow(long id, String bookingId, String type, String payload) {}

@Component
class Outbox {
    /** Must run inside the caller's transaction. */
    public void add(String bookingId, String type, Object event) {
        // TODO: serialize and insert
    }
}

@Component
class OutboxRelay {
    @Scheduled(fixedDelayString = "PT1S")
    public void publishWaiting() {
        // TODO: claim a batch, send it, mark it as published
    }
}`,
      hints: [
        `For the writing half, \`@Transactional(propagation = Propagation.MANDATORY)\` throws if there is no transaction. That catches the mistake of writing the event on its own.`,
        `The relay's query is close to the seat sweeper's: \`where published_at is null order by id limit 100 for update skip locked\`. The row locks last until the relay's transaction ends.`,
        `\`kafka.send(...)\` returns a \`CompletableFuture\`. Returning from \`send\` doesn't mean the broker has the message. Wait for the result, with a timeout, **before** you set \`published_at\`.`,
      ],
      solution: `\`\`\`java
@Component
class Outbox {
    private final JdbcClient jdbc;
    private final JsonMapper json;
    Outbox(JdbcClient jdbc, JsonMapper json) { this.jdbc = jdbc; this.json = json; }

    @Transactional(propagation = Propagation.MANDATORY)
    public void add(String bookingId, String type, Object event) {
        jdbc.sql("insert into outbox(booking_id, type, payload) values (:bookingId, :type, :payload)")
            .param("bookingId", bookingId)
            .param("type", type)
            .param("payload", json.writeValueAsString(event))
            .update();
    }
}

@Component
class OutboxRelay {
    private final JdbcClient jdbc;
    private final KafkaTemplate<String, String> kafka;
    OutboxRelay(JdbcClient jdbc, KafkaTemplate<String, String> kafka) { this.jdbc = jdbc; this.kafka = kafka; }

    @Scheduled(fixedDelayString = "PT1S")
    @Transactional(rollbackFor = Exception.class)
    public void publishWaiting() throws Exception {
        List<OutboxRow> rows = jdbc.sql("""
                select id, booking_id, type, payload from outbox
                where published_at is null
                order by id limit 100
                for update skip locked
                """).query(OutboxRow.class).list();

        for (OutboxRow row : rows) {
            var message = new ProducerRecord<>("booking-events", row.bookingId(), row.payload());
            message.headers().add("event-id", Long.toString(row.id()).getBytes(UTF_8));
            message.headers().add("event-type", row.type().getBytes(UTF_8));
            kafka.send(message).get(5, TimeUnit.SECONDS);          // wait for the broker
            jdbc.sql("update outbox set published_at = now() where id = :id")
                .param("id", row.id()).update();
        }
    }
}
\`\`\`

In \`PaymentWebhookService\`, call \`outbox.add(...)\` next to \`bookings.confirm(...)\`, and remove the direct \`kafka.send\` from the listener.

**Why it's at-least-once:** if the server stops after Kafka accepts a message but before the relay commits, \`published_at\` is still empty and the message is sent again. Consumers use \`event-id\` to ignore the repeat.

**Know the limits:** this keeps a transaction open while talking to Kafka. That's acceptable here because the locked rows belong only to the relay. Also, with several relays, two events for the **same booking** can be claimed by different instances and arrive out of order. If order matters, run a single relay (ShedLock) or use Debezium.

**Go further:** what removes old rows from \`outbox\`, and which metric would tell you the relay has stopped?`,
    },
  },
  conceptMarkdown: `The booking request should do **only what must be consistent right now**: flip seats to BOOKED and record the booking. Everything else (email, QR ticket, loyalty points, analytics) can happen a moment later, in the background, with retries.

\`\`\`diagram
---
title: Event-driven checkout
---
flowchart TD
  gw[Payment gateway] -->|webhook| hook["/api/payments/webhook<br/>verify signature, dedupe by event id"]
  hook --> tx
  subgraph tx ["BookingService.confirm() — one @Transactional"]
    direction TB
    u[UPDATE show_seats to BOOKED] --> b[INSERT booking] --> o["INSERT outbox_event<br/>BookingConfirmed"]
  end
  tx -->|after commit| listener["@TransactionalEventListener<br/>AFTER_COMMIT, @Async"]
  tx -->|after commit| relay[Outbox relay]
  listener --> mail[send email + QR]
  relay --> kafka[["Kafka topic booking-events"]]
  kafka --> notify[notification-service]
  kafka --> stats[analytics-service]
\`\`\`

## Spring application events

\`ApplicationEventPublisher.publishEvent(new BookingConfirmed(...))\` separates the booking logic from its side effects. The booking service doesn't need to know that emails exist. One trap: a plain \`@EventListener\` runs **synchronously, inside the publisher's transaction**. If the transaction later rolls back, the email has still gone out.

Use \`@TransactionalEventListener(phase = AFTER_COMMIT)\` so side effects only happen for bookings that actually committed. Inside an \`AFTER_COMMIT\` listener the original transaction has already finished. If you need to write to the database there, start a new transaction with \`REQUIRES_NEW\`.

## @Async and thread pools

\`@Async\` (enabled with \`@EnableAsync\`) runs the method on a \`TaskExecutor\`, so the caller returns right away. Things to know:

- It works through a proxy, so **self-invocation runs synchronously**, just like \`@Transactional\`.
- A \`void\` method's exceptions go to \`AsyncUncaughtExceptionHandler\`, which only logs them by default. Return \`CompletableFuture<T>\` if the caller needs the result or the failure.
- With \`spring.threads.virtual.enabled=true\`, Spring Boot's auto-configured executor uses **virtual threads**, which suit I/O-heavy work like SMTP calls.

## Releasing expired seat holds

Seat holds expire after 10 minutes (module 4). A \`@Scheduled\` sweeper flips \`HELD\` rows with \`held_until < now()\` back to \`AVAILABLE\`. With 3 app instances, all 3 run the job, so either use \`FOR UPDATE SKIP LOCKED\` so each instance claims different rows, or run it on one instance with **ShedLock**. Don't rely on Redis keyspace notifications for this: they're fire-and-forget and get lost if no subscriber is connected.

## Idempotent payment webhooks

Payment gateways deliver webhooks **at least once**. You'll see duplicates, retries and out-of-order events. Make the handler idempotent:

1. Verify the signature (HMAC) **before** you parse the body.
2. Insert the gateway's \`event_id\` into \`processed_webhooks\`, which has a **unique constraint**, using \`ON CONFLICT DO NOTHING\`. If 0 rows were inserted it's a duplicate, so return \`200\` and do nothing.
3. Make state transitions conditional: \`UPDATE bookings SET status='CONFIRMED' WHERE id=? AND status='PENDING'\`.
4. Reply \`2xx\` quickly. Do the heavy work asynchronously.

## Kafka / RabbitMQ & the outbox pattern

Use a broker when other *services* need the event, or when it has to survive restarts and be replayed. Writing to the DB and to Kafka are two separate systems (the **dual-write problem**): one can succeed while the other fails. The **transactional outbox** fixes this. Insert the event into an \`outbox\` table in the *same* DB transaction, then a relay (a poller, or Debezium CDC) publishes it. Consumers must be idempotent, because delivery is at-least-once. Use \`bookingId\` as the Kafka key so all events for one booking stay ordered on one partition.
`,
  javaCodeSnippet: `package com.cinebook.booking.events;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.scheduling.annotation.*;
import org.springframework.stereotype.*;
import org.springframework.transaction.annotation.*;
import org.springframework.transaction.event.*;
import java.time.Instant;
import java.util.List;

// ---- events/BookingConfirmed.java -------------------------------------
public record BookingConfirmed(String bookingId, long showId, String userEmail,
                               List<String> seats, Instant confirmedAt) {}

// ---- payment/PaymentWebhookService.java -------------------------------
@Service
class PaymentWebhookService {

    private final JdbcClient jdbc;
    private final BookingService bookings;
    private final ApplicationEventPublisher events;

    PaymentWebhookService(JdbcClient jdbc, BookingService bookings, ApplicationEventPublisher events) {
        this.jdbc = jdbc;
        this.bookings = bookings;
        this.events = events;
    }

    /** Idempotent: safe to receive the same webhook any number of times. */
    @Transactional
    public void handle(PaymentWebhook hook) {                 // signature already verified
        int inserted = jdbc.sql("""
                insert into processed_webhooks(event_id, received_at) values (:id, now())
                on conflict (event_id) do nothing
                """).param("id", hook.eventId()).update();
        if (inserted == 0) return;                             // duplicate: ack and do nothing

        switch (hook.status()) {
            case "captured" -> {
                // conditional transition: only PENDING -> CONFIRMED
                BookingConfirmed confirmed = bookings.confirm(hook.bookingId(), hook.gatewayTxnId());
                events.publishEvent(confirmed);                // delivered after commit (see listener)
            }
            case "failed" -> bookings.failAndReleaseSeats(hook.bookingId(), hook.failureReason());
            default -> { /* ignore events we don't care about */ }
        }
    }
}

// ---- notifications/BookingNotificationListener.java -------------------
@Component
class BookingNotificationListener {

    private final TicketMailer mailer;
    private final QrTicketGenerator qr;
    private final KafkaTemplate<String, BookingConfirmed> kafka;

    BookingNotificationListener(TicketMailer mailer, QrTicketGenerator qr,
                                KafkaTemplate<String, BookingConfirmed> kafka) {
        this.mailer = mailer;
        this.qr = qr;
        this.kafka = kafka;
    }

    @Async                                                     // don't block the webhook thread
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onConfirmed(BookingConfirmed e) {             // void: async listeners can't return events
        byte[] ticket = qr.generate(e.bookingId(), e.showId(), e.seats());
        mailer.sendTicket(e.userEmail(), e.bookingId(), ticket);
        // key = bookingId -> all events of one booking land on the same partition, in order
        kafka.send("booking-events", e.bookingId(), e);
    }
}

// ---- holds/ExpiredHoldSweeper.java ------------------------------------
@Component
class ExpiredHoldSweeper {

    private final JdbcClient jdbc;
    ExpiredHoldSweeper(JdbcClient jdbc) { this.jdbc = jdbc; }

    /** Runs on every instance; SKIP LOCKED makes instances claim disjoint batches. */
    @Scheduled(fixedDelayString = "PT15S")
    @Transactional
    public void releaseExpiredHolds() {
        int released = jdbc.sql("""
                update show_seats set status = 'AVAILABLE', held_until = null, hold_token = null
                where id in (
                    select id from show_seats
                    where status = 'HELD' and held_until < now()
                    order by id
                    limit 500
                    for update skip locked)
                """).update();
        if (released > 0) Metrics.counter("seat.holds.released").increment(released);
    }
}

// ---- config/AsyncConfig.java ------------------------------------------
@Configuration
@EnableAsync
@EnableScheduling
class AsyncConfig implements AsyncConfigurer {
    @Override
    public AsyncUncaughtExceptionHandler getAsyncUncaughtExceptionHandler() {
        return (ex, method, params) -> log.error("Async failure in {}", method.getName(), ex);
    }
}
// application.yaml:  spring.threads.virtual.enabled: true   -> @Async + @Scheduled use virtual threads
`,
  quiz: [
    {
      questionText:
        "BookingService publishes `BookingConfirmed` inside a @Transactional method. The listener is a plain `@EventListener` that sends the email. Then the commit fails on a constraint violation. What does the user experience?",
      options: [
        "No email: events are only delivered after commit",
        "They get a confirmation email for a booking that doesn't exist",
        "The email is queued and discarded on rollback",
        "The listener throws, which triggers the rollback",
      ],
      correctOptionIndex: 1,
      explanation:
        "A plain `@EventListener` runs synchronously the moment `publishEvent` is called, inside the still-open transaction. The email goes out, then the commit fails. `@TransactionalEventListener(phase = AFTER_COMMIT)` exists for exactly this case. Spring has no hidden email queue tied to transactions, and the listener itself didn't throw.",
    },
    {
      questionText:
        "`sendTicketEmail()` is annotated `@Async`, but checkout still takes 3 seconds longer, the time SMTP takes. It's called as `this.sendTicketEmail(booking)` from `confirm()` in the same class. Why?",
      options: [
        "@Async needs a return type of CompletableFuture",
        "Self-invocation skips the proxy, so the method runs synchronously on the caller's thread",
        "The default executor has only one thread",
        "@Async doesn't work in @Transactional classes",
      ],
      correctOptionIndex: 1,
      explanation:
        "Like `@Transactional`, `@Async` is applied by a proxy, and `this.method()` never reaches it. Move the method to another bean, or publish an event handled by an async listener. `void` return types are allowed with `@Async`. Executor size would cause queuing, not this. @Async and @Transactional work fine together across beans.",
    },
    {
      questionText:
        "The gateway sends `payment.captured` (event_id `evt_9`) twice within 200ms because your first 200 response was slow. What's the safest way to make processing idempotent?",
      options: [
        "Check `if (booking.getStatus() == CONFIRMED) return;` before processing",
        "Use synchronized on the webhook handler method",
        "Insert evt_9 into a table with a UNIQUE constraint in the same transaction as the state change, using ON CONFLICT DO NOTHING, and stop if no row was inserted",
        "Add a Thread.sleep so retries arrive after the first one finishes",
      ],
      correctOptionIndex: 2,
      explanation:
        "The unique constraint makes the database settle the race atomically, even across many app instances. A status check on its own is check-then-act: both requests can pass it before either commits. `synchronized` only works within a single JVM, and you run several. Sleeping just makes the race less likely, it doesn't remove it. Conditional state updates (`WHERE status='PENDING'`) are a good second layer.",
    },
    {
      questionText:
        "The hold-expiry `@Scheduled` job runs on all 4 instances of the booking service. What's the main risk, and the PostgreSQL-native fix?",
      options: [
        "No risk: @Scheduled runs on only one instance automatically",
        "All 4 instances process the same rows, wasting work and fighting over locks. Claim rows with `FOR UPDATE SKIP LOCKED` so each instance takes a different batch",
        "@Scheduled jobs can't use transactions",
        "The JVM will deadlock",
      ],
      correctOptionIndex: 1,
      explanation:
        "`@Scheduled` is per-JVM. It knows nothing about other instances. With SKIP LOCKED, each instance's sub-select skips rows another transaction has already locked, so batches never overlap and nobody waits. ShedLock (one leader runs the job) is the other common answer. Scheduled methods can be transactional, and there's no JVM deadlock here.",
    },
    {
      questionText:
        "You publish BookingConfirmed, BookingCancelled and RefundIssued events for the same booking to a 12-partition Kafka topic. Consumers sometimes process RefundIssued before BookingConfirmed. What fixes the ordering?",
      options: [
        "Use a single consumer thread",
        "Use bookingId as the message key, so every event for a booking goes to the same partition, which Kafka keeps in order",
        "Set acks=all on the producer",
        "Increase the partition count",
      ],
      correctOptionIndex: 1,
      explanation:
        "Kafka only guarantees order **within a partition**. Without a key, messages are spread across partitions. Keying by bookingId keeps per-booking order while different bookings still run in parallel. A single consumer doesn't help if the messages are already in different partitions. acks=all is about durability, not ordering. More partitions makes it worse.",
    },
  ],
  resources: [
    {
      title: "Spring Events (incl. @TransactionalEventListener)",
      url: "https://www.baeldung.com/spring-events",
      resourceType: "ARTICLE",
      sourceName: "Baeldung",
      durationLabel: "10 min read",
      topicFocus: "ApplicationEventPublisher, transaction phases",
    },
    {
      title: "How To Do @Async in Spring",
      url: "https://www.baeldung.com/spring-async",
      resourceType: "ARTICLE",
      sourceName: "Baeldung",
      durationLabel: "8 min read",
      topicFocus: "@Async, executors, exception handling",
    },
    {
      title: "Pattern: Transactional Outbox",
      url: "https://microservices.io/patterns/data/transactional-outbox.html",
      resourceType: "ARTICLE",
      sourceName: "microservices.io (Chris Richardson)",
      durationLabel: "6 min read",
      topicFocus: "Dual-write problem",
    },
    {
      title: "Receive webhook events (retries, duplicates, signatures)",
      url: "https://docs.stripe.com/webhooks",
      resourceType: "ARTICLE",
      sourceName: "Stripe Docs",
      durationLabel: "15 min read",
      topicFocus: "Idempotent webhook handling",
    },
    {
      title: "Spring Boot + Apache Kafka tutorial (search)",
      url: yt("Amigoscode Spring Boot Kafka tutorial"),
      resourceType: "YOUTUBE",
      sourceName: "Amigoscode",
      durationLabel: "~1 hr",
      topicFocus: "KafkaTemplate, @KafkaListener",
    },
    {
      title: "Spring application events & @Async (search)",
      url: yt("Dan Vega Spring application events"),
      resourceType: "YOUTUBE",
      sourceName: "Dan Vega",
      durationLabel: "~20 min",
      topicFocus: "Decoupling side effects",
    },
  ],
};

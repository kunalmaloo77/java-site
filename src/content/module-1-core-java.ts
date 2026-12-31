import { type SeedModule, yt } from "./types";

export const module1: SeedModule = {
  id: 1,
  slug: "core-java-25",
  orderIndex: 1,
  title: "Core Java & Modern Java 25 Essentials",
  summary:
    "Model the booking domain with records, sealed types and pattern matching, then query shows with streams and Optional, the way the rest of the project is written.",
  fileName: "booking/domain/ShowCatalog.java",
  lesson: {
    problem: `CineBook's booking page has to show each customer the state of their payment: waiting, paid, or failed. Support staff, the confirmation email and the refund job all read the same state.

**What the business needs**

- A customer never sees "Paid" unless the gateway confirmed the payment.
- A failed payment says why it failed and whether the customer can retry.
- A booking that has been created can't be changed by accident as it passes between layers.

**What makes it hard**

- New payment states will be added later. Every place that handles a state has to be updated, and nobody remembers all of them.
- Money has to add up exactly.

The question for this module: *how much of this can the compiler guarantee, so that a forgotten case is a build error and not a support ticket?*`,
    naive: `Most people start with one mutable class, a \`String\` for the status, and an \`if\` chain wherever a label is needed:

\`\`\`java
public class Booking {
    public String id;
    public double total;
    public List<String> seats;
    public String status;          // "PENDING", "PAID" or "FAILED"
    public String failureReason;   // only set when status is "FAILED"
}

public class BookingView {
    public String label(Booking b) {
        if (b.status.equals("PENDING")) return "Awaiting payment";
        if (b.status.equals("FAILED"))  return "Payment failed: " + b.failureReason;
        return "Paid";             // the only status left
    }
}
\`\`\`

**Why it looks right:** it's short, it compiles, and it works for all three states that exist today. A happy-path test passes.`,
    failure: `A second payment gateway goes live. Its adapter reports a declined card with a different word:

\`\`\`java
booking.status = "DECLINED";       // the first gateway used "FAILED"
\`\`\`

| Step | What happens |
|---|---|
| 1 | The customer's card is declined and the adapter stores \`"DECLINED"\` |
| 2 | \`label()\` compares it with \`"PENDING"\`, then \`"FAILED"\`. Neither matches |
| 3 | The method falls through to \`return "Paid"\` |
| 4 | The customer sees **Paid** and turns up at the cinema without a valid booking |

Nothing crashed and nothing was logged. The compiler had no way to know that \`"DECLINED"\` was a new case.

### Three more bugs in the same class

- **Impossible states are allowed.** Nothing stops \`status = "PAID"\` together with \`failureReason = "Card expired"\`.
- **Shared mutable data.** Any code holding the \`seats\` list can add to it after the total was calculated.
- **\`double\` for money.** \`0.1 + 0.2\` is \`0.30000000000000004\`, so totals drift away from what the gateway charged.

**Root cause:** the rules live in developers' heads. The types accept any string, any combination of fields, and any later change.`,
    improved: `Each part of the failure gets a fix the compiler or the constructor can enforce:

| Failure | Fix |
|---|---|
| Unknown status falls through to "Paid" | \`sealed interface PaymentStatus\` with a \`switch\` that has no \`default\` |
| Paid booking with a failure reason | Each state is its own record and carries only its own data |
| Seat list changed after creation | \`List.copyOf\` in the record's compact constructor |
| Totals drift | \`BigDecimal\`, added with \`reduce\` |

A gateway adapter now has to turn its own vocabulary into one of the three types. \`"DECLINED"\` becomes \`new Failed("Card declined", true)\` at the edge of the system, and an unknown word can be rejected right there.

When reading the project code, look at \`isTerminal()\` and \`describe()\`. Neither has a \`default\` branch, and that is deliberate.`,
    tradeoffs: `| Approach | Choose it when | Avoid it when |
|---|---|---|
| **Sealed interface + records** | The set of cases is closed and each case carries different data | Other teams or plugins need to add their own cases |
| **Enum** | The cases are plain labels with the same data (or none), such as \`Language\` | Each case needs its own fields |
| **Ordinary interface** | Anyone may add an implementation, such as a new \`PaymentGateway\` | You need the compiler to prove every case is handled |
| **String or lookup table** | Values are defined by users or change without a deploy | Code makes decisions based on the value |

### Costs to know about

- **Persistence:** JPA doesn't map a sealed hierarchy of records to columns for you. A common choice is an enum column plus a few nullable columns, converted to the sealed type in the domain layer.
- **JSON:** deserializing into a sealed interface needs a type discriminator, so agree on it with API clients.
- **Records aren't entities.** They suit DTOs, events and value objects. JPA entities stay as classes.
- **Streams aren't always clearer.** A plain loop is fine when you need early exits, checked exceptions or several results at once.`,
    exercise: {
      brief: `**The task:** theaters can now cancel a show, so CineBook has to refund paid bookings. Add a \`Refunded\` state and let the compiler lead you to every place that needs a decision.

The starter is a single file. Save it as \`Refunds.java\` and run it with \`java Refunds.java\` on JDK 25. No build tool is needed.`,
      acceptanceCriteria: [
        `\`Refunded\` carries a refund id, the refunded amount and the time of the refund.`,
        `You add the new type **first**, compile, and read the errors before changing anything else.`,
        `No \`switch\` over \`PaymentStatus\` has a \`default\` branch.`,
        `A refund with an amount of zero or less can't be created.`,
        `\`netPaid\` returns the total minus the refunded amount, so partial refunds work.`,
        `All five checks in \`main\` print \`ok\`.`,
      ],
      starterCode: `import java.math.BigDecimal;
import java.time.Instant;

sealed interface PaymentStatus permits Pending, Confirmed, Failed {}
record Pending(Instant initiatedAt) implements PaymentStatus {}
record Confirmed(String gatewayTxnId, Instant confirmedAt) implements PaymentStatus {}
record Failed(String reason, boolean retryable) implements PaymentStatus {}
// TODO 1: add Refunded(refundId, amount, refundedAt)

String describe(PaymentStatus status) {
    return switch (status) {
        case Pending _                -> "Awaiting payment";
        case Confirmed(var txn, _)    -> "Paid, txn " + txn;
        case Failed(var reason, _)    -> "Failed: " + reason;
    };
}

/** What CineBook has actually kept for a booking. */
BigDecimal netPaid(PaymentStatus status, BigDecimal total) {
    return switch (status) {
        case Pending _, Failed _ -> BigDecimal.ZERO;
        case Confirmed _         -> total;
    };
}

void check(String name, boolean passed) {
    IO.println((passed ? "ok    " : "FAIL  ") + name);
}

void main() {
    var total = new BigDecimal("900.00");
    check("pending keeps nothing", netPaid(new Pending(Instant.now()), total).signum() == 0);
    check("confirmed keeps the total", netPaid(new Confirmed("t1", Instant.now()), total).equals(total));

    // TODO 2: uncomment once Refunded exists
    // var partial = new Refunded("r1", new BigDecimal("300.00"), Instant.now());
    // check("partial refund", netPaid(partial, total).equals(new BigDecimal("600.00")));
    // check("description names the refund", describe(partial).contains("r1"));
    // try {
    //     new Refunded("r2", BigDecimal.ZERO, Instant.now());
    //     check("zero refund rejected", false);
    // } catch (IllegalArgumentException expected) {
    //     check("zero refund rejected", true);
    // }
}`,
      hints: [
        `A sealed interface lists its allowed types. A new record has to appear in two places before the file compiles that far: its own declaration and the \`permits\` list.`,
        `After that, the compiler reports "the switch expression does not cover all possible input values" once per \`switch\`. Those errors are your to-do list. Adding \`default\` would silence them and bring back the original bug.`,
        `Validate in the compact constructor with \`amount.signum() <= 0\`. In \`netPaid\`, a record pattern gives you the amount directly: \`case Refunded(_, var amount, _) -> ...\`.`,
      ],
      solution: `\`\`\`java
sealed interface PaymentStatus permits Pending, Confirmed, Failed, Refunded {}

record Refunded(String refundId, BigDecimal amount, Instant refundedAt) implements PaymentStatus {
    Refunded {
        if (amount.signum() <= 0) throw new IllegalArgumentException("refund must be > 0");
    }
}

String describe(PaymentStatus status) {
    return switch (status) {
        case Pending _                     -> "Awaiting payment";
        case Confirmed(var txn, _)         -> "Paid, txn " + txn;
        case Failed(var reason, _)         -> "Failed: " + reason;
        case Refunded(var id, var amt, _)  -> "Refunded " + amt + ", ref " + id;
    };
}

BigDecimal netPaid(PaymentStatus status, BigDecimal total) {
    return switch (status) {
        case Pending _, Failed _      -> BigDecimal.ZERO;
        case Confirmed _              -> total;
        case Refunded(_, var amt, _)  -> total.subtract(amt);
    };
}
\`\`\`

**Why it works:** you never had to search the codebase for places that read the status. The compiler listed them.

**Go further:** \`netPaid\` goes negative if the refund is larger than the total. \`Refunded\` can't check that, because it doesn't know the total. Which type should own that rule?`,
    },
  },
  conceptMarkdown: `Every later module builds on a small, **immutable domain model**. Java 25 (the current LTS) lets you say a lot with very little code: records for data, sealed hierarchies for closed sets of states, and \`switch\` pattern matching to handle them exhaustively.

\`\`\`diagram
---
title: Domain model used throughout the course
---
classDiagram
  direction TB
  Theater "1" --> "*" Screen
  Screen "1" --> "*" Seat
  Screen "1" --> "*" Show
  Movie "1" --> "*" Show
  Show "1" --> "*" Booking
  Booking "1" --> "1" Payment
  Payment --> PaymentStatus
  class PaymentStatus {
    <<sealed>>
  }
  PaymentStatus <|.. Pending
  PaymentStatus <|.. Confirmed
  PaymentStatus <|.. Failed
  class SeatDto {
    <<record DTO>>
  }
  class BookingResponse {
    <<record DTO>>
  }
\`\`\`

## Records for immutable DTOs

A \`record\` is a transparent carrier for data. The compiler writes the constructor, accessors (\`seatNumber()\`, not \`getSeatNumber()\`), \`equals\`, \`hashCode\` and \`toString\` for you. Fields are \`private final\`, so a \`BookingResponse\` can't be changed after you build it. That makes it safe to cache, log and share between threads.

Validate and copy defensively in the **compact constructor**:

\`\`\`java
public record BookingResponse(String bookingId, long showId, List<SeatDto> seats, BigDecimal total) {
    public BookingResponse {
        Objects.requireNonNull(bookingId, "bookingId");
        if (total.signum() < 0) throw new IllegalArgumentException("total must be >= 0");
        seats = List.copyOf(seats); // shallow immutability is NOT automatic for collections
    }
}
\`\`\`

> **Rule of thumb:** use records for DTOs, value objects (\`SeatId\`, \`Money\`) and events. Don't use them for JPA entities: entities need a no-arg constructor, mutable state and proxyable (non-final) classes.

## Sealed types for PaymentStatus

A payment is *exactly one of* pending, confirmed or failed. A \`sealed interface\` with a \`permits\` list encodes that **closed set** in the type system. Each variant can carry its own data: a \`Failed\` has a reason, a \`Confirmed\` has the gateway transaction id.

\`\`\`java
public sealed interface PaymentStatus permits Pending, Confirmed, Failed {}
public record Pending(Instant initiatedAt) implements PaymentStatus {}
public record Confirmed(String gatewayTxnId, Instant at) implements PaymentStatus {}
public record Failed(String reason, boolean retryable) implements PaymentStatus {}
\`\`\`

## Pattern matching with switch

Because the hierarchy is sealed, a \`switch\` over \`PaymentStatus\` can be **exhaustive without a \`default\`**. If someone later adds \`Refunded\`, every switch that doesn't handle it stops compiling. That's what you want: the compiler finds every place that needs updating. Record patterns let you take the components apart inline:

\`\`\`java
String label = switch (status) {
    case Pending p                          -> "Awaiting payment";
    case Confirmed(var txn, var at)         -> "Paid (" + txn + ")";
    case Failed(var reason, var retryable) when retryable -> "Retry: " + reason;
    case Failed(var reason, var _)          -> "Failed: " + reason;
};
\`\`\`

\`_\` (unnamed variable, final since Java 22) means "I don't need this component".

## Streams & lambdas for show search

The "shows near me" screen filters by **city, language and start time**, then groups the results by movie. Streams describe *what* you want rather than *how* to loop. Intermediate operations (\`filter\`, \`map\`, \`sorted\`) are **lazy**: nothing runs until a terminal operation (\`toList()\`, \`collect\`, \`count\`) asks for results.

\`\`\`java
Map<String, List<Show>> eveningHindiShowsByMovie = shows.stream()
    .filter(s -> s.city().equalsIgnoreCase("Mumbai"))
    .filter(s -> s.language() == Language.HINDI)
    .filter(s -> s.startsAt().toLocalTime().isAfter(LocalTime.of(18, 0)))
    .sorted(Comparator.comparing(Show::startsAt))
    .collect(Collectors.groupingBy(Show::movieTitle, TreeMap::new, Collectors.toList()));
\`\`\`

> In production this filtering belongs in SQL (module 3). In-memory streams are for data already loaded, such as the seats of a single screen.

## Optional without the footguns

\`Optional\` is a **return type** that tells the caller "this might be missing". Use \`map\`/\`filter\`/\`orElseThrow\` instead of \`isPresent()\` + \`get()\`. Don't use it for fields, method parameters or collections (return an empty list instead).

\`\`\`java
Seat seat = seatRepository.findById(seatId)
    .filter(Seat::isAvailable)
    .orElseThrow(() -> new SeatAlreadyBookedException(seatId));
\`\`\`

Watch out: \`orElse(x)\` **always evaluates** \`x\`, even when a value is present. Use \`orElseGet(() -> ...)\` when the fallback is expensive.

## Java 25 features worth naming in interviews

- **Virtual threads** (final in 21): cheap threads for blocking I/O. Turn them on in Spring Boot with \`spring.threads.virtual.enabled=true\`. Since JDK 24 (JEP 491), \`synchronized\` no longer pins the carrier thread.
- **Scoped values** (final in 25, JEP 506): an immutable, bounded alternative to \`ThreadLocal\` for passing request context, such as the current user, to a large number of virtual threads.
- **Stream gatherers** (final in 24): custom intermediate operations, e.g. \`.gather(Gatherers.windowFixed(10))\` to batch seat updates.
- **Flexible constructor bodies** (final in 25): you can validate arguments *before* calling \`super(...)\`.
- **Compact source files & instance \`main\`** (final in 25): \`void main() { ... }\` scripts, handy for quick experiments.
`,
  javaCodeSnippet: `package com.cinebook.booking.domain;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import java.util.stream.*;

// ---- dto/SeatDto.java -------------------------------------------------
public record SeatDto(String seatNumber, SeatCategory category, BigDecimal price) {
    public SeatDto {
        Objects.requireNonNull(seatNumber, "seatNumber");
        if (price.signum() < 0) throw new IllegalArgumentException("price must be >= 0");
    }
}

enum SeatCategory { RECLINER, PREMIUM, EXECUTIVE }

// ---- dto/BookingResponse.java -----------------------------------------
public record BookingResponse(String bookingId, long showId, List<SeatDto> seats,
                              BigDecimal total, PaymentStatus paymentStatus) {
    public BookingResponse {
        seats = List.copyOf(seats);              // defensive, unmodifiable copy
    }

    public static BookingResponse of(String id, long showId, List<SeatDto> seats, PaymentStatus status) {
        BigDecimal total = seats.stream()
            .map(SeatDto::price)
            .reduce(BigDecimal.ZERO, BigDecimal::add);
        return new BookingResponse(id, showId, seats, total, status);
    }
}

// ---- payment/PaymentStatus.java ---------------------------------------
public sealed interface PaymentStatus permits Pending, Confirmed, Failed {
    default boolean isTerminal() {
        return switch (this) {                    // exhaustive: no default needed
            case Pending _   -> false;
            case Confirmed _, Failed _ -> true;
        };
    }
}
record Pending(Instant initiatedAt) implements PaymentStatus {}
record Confirmed(String gatewayTxnId, Instant confirmedAt) implements PaymentStatus {}
record Failed(String reason, boolean retryable) implements PaymentStatus {}

// ---- ShowCatalog.java -------------------------------------------------
record Show(long id, String movieTitle, String city, Language language,
            LocalDateTime startsAt, int availableSeats) {}

enum Language { HINDI, ENGLISH, TAMIL, TELUGU, MARATHI }

public final class ShowCatalog {

    private final List<Show> shows;

    public ShowCatalog(List<Show> shows) {
        this.shows = List.copyOf(shows);
    }

    /** "Show me Hindi shows in Mumbai after 6pm that still have seats", grouped by movie. */
    public Map<String, List<Show>> search(String city, Language language, LocalTime after) {
        return shows.stream()
            .filter(s -> s.city().equalsIgnoreCase(city))
            .filter(s -> s.language() == language)
            .filter(s -> s.startsAt().toLocalTime().isAfter(after))
            .filter(s -> s.availableSeats() > 0)
            .sorted(Comparator.comparing(Show::startsAt))
            .collect(Collectors.groupingBy(Show::movieTitle, TreeMap::new, Collectors.toList()));
    }

    public Optional<Show> nextShowFor(String movieTitle, LocalDateTime now) {
        return shows.stream()
            .filter(s -> s.movieTitle().equals(movieTitle))
            .filter(s -> s.startsAt().isAfter(now))
            .min(Comparator.comparing(Show::startsAt));
    }

    public String describe(PaymentStatus status) {
        return switch (status) {
            case Pending(var at)                     -> "Awaiting payment since " + at;
            case Confirmed(var txn, var _)           -> "Paid - txn " + txn;
            case Failed(var reason, var retry) when retry -> "Payment failed, retry allowed: " + reason;
            case Failed(var reason, var _)           -> "Payment failed: " + reason;
        };
    }
}
`,
  quiz: [
    {
      questionText:
        "A teammate builds a BookingResponse, then a later step in the request adds another seat to the list it passed in. What does the client see?",
      codeSnippet: `record BookingResponse(String id, List<String> seats) {}

var seats = new ArrayList<>(List.of("A1", "A2"));
var response = new BookingResponse("BK-42", seats);
seats.add("A3");
System.out.println(response.seats());`,
      options: [
        "[A1, A2]: records are deeply immutable",
        "[A1, A2, A3]: the record holds a reference to the same mutable list",
        "UnsupportedOperationException on seats.add",
        "Compile error: records cannot have List components",
      ],
      correctOptionIndex: 1,
      explanation:
        "Records are only *shallowly* immutable: the field is final, but it points to the caller's ArrayList, so the later add shows up in the response. Records don't deep-copy anything, so option A is wrong. No exception is thrown because the ArrayList itself is mutable. Records can have any component type. Fix: `seats = List.copyOf(seats);` in the compact constructor.",
    },
    {
      questionText:
        "PaymentStatus is `sealed ... permits Pending, Confirmed, Failed`, and a `switch` in BookingService handles all three with no `default`. Someone adds `record Refunded(...) implements PaymentStatus` and puts it in the permits list. What happens?",
      options: [
        "It compiles. Refunded falls through to the first matching case at runtime",
        "It compiles, but the switch throws MatchException when it sees a Refunded",
        "The switch stops compiling because it's no longer exhaustive",
        "Nothing, because sealed interfaces can't be extended after release",
      ],
      correctOptionIndex: 2,
      explanation:
        "A pattern `switch` over a sealed type with no `default` must be exhaustive, so the compiler rejects it until Refunded is handled. That's the main benefit of sealed types: the compiler lists every place to update. There's no fall-through between patterns. MatchException is only a runtime safety net for separately compiled code. You can extend a sealed type freely by editing its permits list.",
    },
    {
      questionText: "Predict the output.",
      codeSnippet: `List<String> cities = List.of("Mumbai", "Pune", "Delhi");
cities.stream()
      .filter(c -> c.length() > 4)
      .peek(c -> System.out.println("matched " + c));
System.out.println("done");`,
      options: [
        "matched Mumbai, matched Delhi, done",
        "done",
        "matched Mumbai, matched Pune, matched Delhi, done",
        "IllegalStateException: stream has already been operated upon",
      ],
      correctOptionIndex: 1,
      explanation:
        "Streams are lazy. Without a terminal operation (toList, forEach, count…) the pipeline never runs, so `peek` never fires and only `done` is printed. Option A is what you'd get with a terminal op added (Pune has 4 characters, so it's filtered out). The IllegalStateException only happens when you reuse a stream that already ran a terminal operation.",
    },
    {
      questionText:
        "`findCachedShow()` returns a non-empty Optional, but the logs still show a database call every time. Why?",
      codeSnippet: `Show show = findCachedShow(showId)
        .orElse(showRepository.loadFromDatabase(showId));`,
      options: [
        "Optional.orElse always evaluates its argument, even when a value is present",
        "findCachedShow must be returning Optional.empty()",
        "Optional caches nothing, so you need Optional.ofNullable",
        "The JIT inlines orElse into a loop",
      ],
      correctOptionIndex: 0,
      explanation:
        "`orElse(x)` is an ordinary method call, so Java evaluates `x` before it's invoked, whatever the Optional holds. Use `orElseGet(() -> showRepository.loadFromDatabase(showId))` so the fallback only runs when the Optional is empty. The other options make up behaviour that doesn't exist.",
    },
    {
      questionText: "What does this print?",
      codeSnippet: `record SeatId(long showId, String seat) {}

Set<SeatId> held = new HashSet<>();
held.add(new SeatId(7, "C4"));
System.out.println(held.contains(new SeatId(7, "C4")));`,
      options: [
        "false: they are two different objects",
        "true: records generate equals/hashCode from all components",
        "Compile error: records can't be HashSet keys",
        "true, but only if you override hashCode manually",
      ],
      correctOptionIndex: 1,
      explanation:
        "Records get value-based `equals` and `hashCode` built from all their components, so two SeatIds with the same values are equal and hash to the same bucket. That makes records good map/set keys, which is why the project uses SeatId for in-memory seat maps. With a plain class you'd get identity equality (false) unless you wrote equals/hashCode yourself.",
    },
  ],
  resources: [
    {
      title: "Java Records: the record keyword explained",
      url: "https://www.baeldung.com/java-record-keyword",
      resourceType: "ARTICLE",
      sourceName: "Baeldung",
      durationLabel: "8 min read",
      topicFocus: "Records, compact constructors",
    },
    {
      title: "Sealed Classes and Interfaces",
      url: "https://www.baeldung.com/java-sealed-classes-interfaces",
      resourceType: "ARTICLE",
      sourceName: "Baeldung",
      durationLabel: "10 min read",
      topicFocus: "Sealed hierarchies, exhaustiveness",
    },
    {
      title: "JDK 25: the full list of final & preview JEPs",
      url: "https://openjdk.org/projects/jdk/25/",
      resourceType: "ARTICLE",
      sourceName: "OpenJDK",
      durationLabel: "5 min read",
      topicFocus: "Java 25 feature set",
    },
    {
      title: "Java 25 new features walkthrough (search, official Java channel)",
      url: yt("Java 25 new features official Java channel"),
      resourceType: "YOUTUBE",
      sourceName: "Java (Oracle)",
      durationLabel: "~30 min",
      topicFocus: "Java 25 LTS overview",
    },
    {
      title: "Java Streams & Optional crash course (search)",
      url: yt("Amigoscode Java streams tutorial"),
      resourceType: "YOUTUBE",
      sourceName: "Amigoscode",
      durationLabel: "~45 min",
      topicFocus: "Streams, lambdas, collectors",
    },
  ],
};

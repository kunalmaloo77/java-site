import { type SeedModule, yt } from "./types";

export const module4: SeedModule = {
  id: 4,
  slug: "concurrency-seat-locking",
  orderIndex: 4,
  title: "Concurrency & High-Traffic Seat Locking",
  summary:
    "Two users click seat F7 at the same millisecond. This module covers transaction isolation, optimistic (@Version) and pessimistic (SELECT … FOR UPDATE) locking, and Redis TTL seat holds that keep blockbuster launches from double-booking.",
  fileName: "booking/service/SeatHoldService.java",
  conceptMarkdown: `This is the module interviewers dig into most. The requirement sounds simple: **a seat for a show can be sold at most once**. It has to hold up when 50,000 people open the same "Avengers, Friday 9pm" page within a minute.

\`\`\`diagram
---
title: The race (no locking, READ COMMITTED)
---
sequenceDiagram
  participant A as T1 (Asha)
  participant DB as show_seats
  participant R as T2 (Ravi)
  A->>DB: SELECT status WHERE id=F7
  DB-->>A: AVAILABLE
  R->>DB: SELECT status WHERE id=F7
  DB-->>R: AVAILABLE
  A->>DB: UPDATE SET status='HELD', user=asha
  A->>DB: COMMIT
  R->>DB: UPDATE SET status='HELD', user=ravi
  R->>DB: COMMIT
  Note over DB,R: Lost update: Ravi overwrote Asha
\`\`\`

## The race condition & check-then-act

The bug is **check-then-act**: we read the state, decide in Java, then write, assuming nothing changed in between. A database transaction alone doesn't fix this. PostgreSQL's default isolation, **READ COMMITTED**, lets both transactions read \`AVAILABLE\`. You need one of these:

1. a **conditional write**: \`UPDATE ... WHERE id = :id AND status = 'AVAILABLE'\`, then check that the row count is 1
2. **optimistic locking** (a version check)
3. **pessimistic locking** (a row lock)
4. a **unique constraint** as the final backstop: \`UNIQUE(show_id, seat_id)\` on \`booking_seats\`

## @Transactional: isolation, propagation, rollback

- **Isolation**: READ COMMITTED (the Postgres default) prevents dirty reads. REPEATABLE READ in Postgres is snapshot isolation; it detects concurrent updates to the same row and fails with a serialization error. SERIALIZABLE also catches write skew, at the cost of retries.
- **Propagation**: \`REQUIRED\` (the default) joins the caller's transaction. \`REQUIRES_NEW\` suspends it and starts a separate one. Use that for an audit log entry that must survive a rollback.
- **Rollback rules**: by default only **unchecked** exceptions (\`RuntimeException\`, \`Error\`) roll back. A checked \`PaymentDeclinedException\` will **commit** unless you add \`rollbackFor\`.
- **Proxy gotcha**: \`@Transactional\` works through a Spring proxy. Calling \`this.holdSeats()\` from inside the same bean **skips the proxy**, so no transaction starts. The same applies to private methods.

## Optimistic locking with @Version

Every \`ShowSeat\` row has a \`version\` column. Hibernate adds it to the \`WHERE\` clause of the update:

\`\`\`sql
UPDATE show_seats SET status='HELD', version=4 WHERE id=:id AND version=3
\`\`\`

If another transaction already bumped the version, 0 rows match and Hibernate throws \`OptimisticLockException\`, which Spring translates to \`ObjectOptimisticLockingFailureException\`. There are **no locks held** while the user thinks, so reads stay fast. That works well when conflicts are rare, for example an ordinary Tuesday show. On a hot seat during a launch, most attempts fail and you end up mapping lots of exceptions to 409.

## Pessimistic locking with SELECT … FOR UPDATE

\`@Lock(LockModeType.PESSIMISTIC_WRITE)\` makes the query \`SELECT ... FOR UPDATE\`. The second transaction **blocks** until the first commits, then re-reads the latest committed row, sees \`HELD\` and fails cleanly. It's correct under heavy contention, but:

- keep the transaction **short**: lock, update, commit. Never call the payment gateway while holding a row lock.
- set a lock timeout (\`jakarta.persistence.lock.timeout\`), or use \`NOWAIT\` / \`SKIP LOCKED\`
- lock several seats in a **deterministic order** (\`ORDER BY id\`) to avoid deadlocks when two users pick overlapping seats

## Temporary seat holds with Redis TTL

Real checkout takes minutes (picking seats, then paying). You can't hold a DB row lock for 10 minutes. Instead you **hold** the seat:

\`\`\`diagram
---
title: Two-phase booking
---
sequenceDiagram
  autonumber
  actor U as User
  participant A as Booking service
  participant K as Redis
  participant DB as PostgreSQL
  participant G as Payment gateway
  U->>A: hold seat F7
  A->>K: SET hold:show:42:seat:F7 token NX PX 600000
  A->>DB: UPDATE show_seats to HELD WHERE status='AVAILABLE'
  Note over K,DB: 10-minute hold. The database stays the source of truth
  U->>G: pay (no locks held)
  G->>A: webhook
  A->>DB: UPDATE to BOOKED WHERE status='HELD' AND hold_token matches
  A->>DB: INSERT booking (UNIQUE show_id + seat_id)
  Note over K,DB: If unpaid: the Redis key expires and a sweeper releases rows past held_until
\`\`\`

- \`SET key value NX PX ttl\` is **one atomic command**. \`SETNX\` followed by \`EXPIRE\` is not: a crash between the two leaves a lock that never expires.
- Only release the hold **if you still own it**: compare the token in a Lua script, so a slow user never deletes someone else's newer hold.
- Redis is a fast first filter. **PostgreSQL stays the source of truth**, protected by conditional updates and the unique constraint. Redis can lose keys during a failover, and the database is what stops a double sale.
`,
  javaCodeSnippet: `package com.cinebook.booking.service;

import jakarta.persistence.LockModeType;
import jakarta.persistence.QueryHint;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;
import java.time.*;
import java.util.*;

// ---- ShowSeatRepository.java (locking queries) ------------------------
public interface ShowSeatRepository extends JpaRepository<ShowSeat, Long> {

    /** Pessimistic: SELECT ... FOR UPDATE, ordered by id to prevent deadlocks. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @QueryHints(@QueryHint(name = "jakarta.persistence.lock.timeout", value = "3000"))
    @Query("select ss from ShowSeat ss where ss.show.id = :showId and ss.id in :seatIds order by ss.id")
    List<ShowSeat> lockSeats(long showId, Collection<Long> seatIds);

    /** Conditional write: the race-free "compare-and-set" in plain SQL. */
    @Modifying
    @Query("""
           update ShowSeat ss set ss.status = 'HELD', ss.heldUntil = :until, ss.holdToken = :token
           where ss.id in :seatIds and ss.status = 'AVAILABLE'
           """)
    int holdIfAvailable(Collection<Long> seatIds, LocalDateTime until, String token);
}

// ---- SeatHoldService.java ---------------------------------------------
@Service
public class SeatHoldService {

    private static final Duration HOLD_TTL = Duration.ofMinutes(10);
    private static final RedisScript<Long> RELEASE_IF_OWNER = RedisScript.of("""
            if redis.call('GET', KEYS[1]) == ARGV[1] then
              return redis.call('DEL', KEYS[1])
            end
            return 0
            """, Long.class);

    private final ShowSeatRepository seats;
    private final SeatTransactions seatTx;
    private final StringRedisTemplate redis;

    public SeatHoldService(ShowSeatRepository seats, SeatTransactions seatTx, StringRedisTemplate redis) {
        this.seats = seats;
        this.seatTx = seatTx;
        this.redis = redis;
    }

    /**
     * Phase 1: hold seats for 10 minutes.
     * Redis rejects most contenders quickly; Postgres is the final arbiter.
     */
    @Transactional(isolation = Isolation.READ_COMMITTED, timeout = 5)
    public SeatHold hold(long showId, List<Long> seatIds, String userId) {
        String token = UUID.randomUUID().toString();
        List<Long> sorted = seatIds.stream().sorted().toList();
        List<String> acquired = new ArrayList<>();

        try {
            for (Long seatId : sorted) {
                String key = "hold:show:%d:seat:%d".formatted(showId, seatId);
                // SET key token NX PX 600000: atomic acquire + expiry
                Boolean ok = redis.opsForValue().setIfAbsent(key, token, HOLD_TTL);
                if (!Boolean.TRUE.equals(ok)) {
                    throw new SeatAlreadyBookedException(List.of(String.valueOf(seatId)));
                }
                acquired.add(key);
            }

            // Source of truth: conditional update must touch EVERY requested row
            int updated = seats.holdIfAvailable(sorted, LocalDateTime.now().plus(HOLD_TTL), token);
            if (updated != sorted.size()) {
                throw new SeatAlreadyBookedException(sorted.stream().map(String::valueOf).toList());
            }
            return new SeatHold(token, showId, sorted, Instant.now().plus(HOLD_TTL));
        } catch (RuntimeException e) {
            acquired.forEach(k -> redis.execute(RELEASE_IF_OWNER, List.of(k), token));
            throw e;                                   // unchecked -> transaction rolls back
        }
    }

    /** Alternative: pessimistic locking, simple and correct under heavy contention. */
    @Transactional(timeout = 5)
    public void holdWithRowLocks(long showId, List<Long> seatIds, String token) {
        List<ShowSeat> locked = seats.lockSeats(showId, seatIds);   // blocks competing txns
        for (ShowSeat seat : locked) {
            if (!seat.isAvailable()) throw new SeatAlreadyBookedException(List.of(seat.label()));
            seat.hold(token, LocalDateTime.now().plus(HOLD_TTL));
        }
    }   // commit releases the row locks

    /** Alternative: optimistic locking via @Version, with a bounded retry. */
    public void holdOptimistically(long seatId, String token) {
        for (int attempt = 1; ; attempt++) {
            try {
                seatTx.holdWithVersionCheck(seatId, token);   // @Transactional on ANOTHER bean:
                return;                                       // each retry gets a fresh transaction
            } catch (ObjectOptimisticLockingFailureException e) {
                if (attempt == 3) throw new SeatAlreadyBookedException(List.of(String.valueOf(seatId)));
            }
        }
    }
}

// ---- SeatTransactions.java --------------------------------------------
@Service
class SeatTransactions {
    private final ShowSeatRepository seats;
    SeatTransactions(ShowSeatRepository seats) { this.seats = seats; }

    @Transactional
    public void holdWithVersionCheck(long seatId, String token) {
        ShowSeat seat = seats.findById(seatId).orElseThrow();
        if (!seat.isAvailable()) throw new SeatAlreadyBookedException(List.of(seat.label()));
        seat.hold(token, LocalDateTime.now().plusMinutes(10));
    }   // flush: UPDATE ... SET version = v+1 WHERE id = ? AND version = v
}
`,
  quiz: [
    {
      questionText:
        "`confirmBooking()` calls `this.reserveSeats()`, which is annotated `@Transactional(propagation = REQUIRES_NEW)`. Both methods are in BookingService. What really happens?",
      codeSnippet: `@Service
public class BookingService {
    public void confirmBooking(Long showId, List<Long> seatIds) {
        this.reserveSeats(showId, seatIds);   // internal call
        paymentClient.charge(...);
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    private void reserveSeats(Long showId, List<Long> seatIds) { ... }
}`,
      options: [
        "reserveSeats runs in a new transaction that commits before the charge",
        "reserveSeats runs without the transactional proxy, so no new transaction starts (and private methods can't be proxied anyway)",
        "Spring throws an exception at startup because of the private @Transactional method",
        "reserveSeats joins the caller's transaction because REQUIRES_NEW is ignored on internal calls",
      ],
      correctOptionIndex: 1,
      explanation:
        "Spring's transaction support is proxy-based. `this.reserveSeats()` calls the target object directly and never goes through the proxy, so no transactional advice runs. On top of that, a private method can't be overridden by a CGLIB proxy. Spring doesn't fail at startup; it silently ignores the annotation. Option D is wrong because there's no transaction to join: confirmBooking isn't transactional. Fix: move the method to another bean (e.g. SeatReservationService), use TransactionTemplate, or inject the proxy of the bean into itself.",
    },
    {
      questionText:
        "Asha and Ravi both load seat F7 (`version = 3`) and both call `seat.hold()`, then commit. Asha commits first. What happens to Ravi?",
      options: [
        "His update overwrites Asha's hold (last write wins)",
        "His transaction blocks until Asha's commits, then succeeds",
        "His UPDATE ... WHERE version = 3 matches 0 rows and Hibernate throws OptimisticLockException (wrapped as ObjectOptimisticLockingFailureException)",
        "PostgreSQL raises a deadlock error",
      ],
      correctOptionIndex: 2,
      explanation:
        "With `@Version`, Hibernate adds `AND version = ?` to the UPDATE. Asha's commit bumped the version to 4, so Ravi's statement updates 0 rows, which Hibernate reports as an optimistic lock failure. 'Last write wins' is the bug you'd get *without* @Version. Blocking is pessimistic-lock behaviour. A deadlock needs two transactions each waiting for a lock the other holds.",
    },
    {
      questionText:
        "Payment is declined, and the gateway client throws `PaymentDeclinedException extends Exception` (a checked exception) out of a method annotated with plain `@Transactional`. The method had already set seat statuses to BOOKED. What's in the database afterwards?",
      options: [
        "Seats stay BOOKED: checked exceptions don't trigger rollback by default",
        "Seats revert to HELD: any exception rolls back",
        "It depends on the isolation level",
        "Spring wraps it in UnexpectedRollbackException and rolls back",
      ],
      correctOptionIndex: 0,
      explanation:
        "Spring's default rollback rule (copied from EJB) is to roll back on RuntimeException and Error only. Checked exceptions are treated as 'expected business outcomes' and the transaction **commits**, leaving seats BOOKED with no payment. Use `@Transactional(rollbackFor = PaymentDeclinedException.class)`, or make the exception unchecked. Isolation level has nothing to do with rollback rules.",
    },
    {
      questionText:
        "Two transactions run `SELECT ... FOR UPDATE` on seat F7 under READ COMMITTED (PESSIMISTIC_WRITE). T1 sets status = HELD and commits. What does T2 see once it gets the lock?",
      options: [
        "AVAILABLE: it already read the row before blocking",
        "HELD: after waiting, PostgreSQL re-reads the latest committed version of the locked row",
        "An error, because FOR UPDATE never waits",
        "A snapshot from when T2's transaction started",
      ],
      correctOptionIndex: 1,
      explanation:
        "In READ COMMITTED, a blocked `SELECT ... FOR UPDATE` waits for the locking transaction to finish, then re-checks and returns the **latest committed** row. T2 sees HELD, and your service can throw SeatAlreadyBookedException cleanly. Only NOWAIT fails immediately. Under REPEATABLE READ or SERIALIZABLE, T2 would instead get a serialization failure ('could not serialize access due to concurrent update').",
    },
    {
      questionText:
        "Why do we hold a seat with `SET hold:42:F7 <token> NX PX 600000` instead of `SETNX hold:42:F7 <token>` followed by `EXPIRE hold:42:F7 600`?",
      options: [
        "SETNX is deprecated and removed in Redis 7",
        "The single SET is atomic: if the app crashes between SETNX and EXPIRE, the hold never expires and the seat is locked forever",
        "PX is more precise than seconds, which matters for billing",
        "EXPIRE doesn't work on keys created with SETNX",
      ],
      correctOptionIndex: 1,
      explanation:
        "Atomicity is the reason. With two commands, a crash, timeout or deploy between them leaves a key with **no TTL**, so seat F7 stays unbookable until someone deletes it by hand. `SET ... NX PX` acquires the hold and sets its expiry in one step. SETNX still exists (it's just discouraged), millisecond precision isn't the point, and EXPIRE works on any key.",
    },
  ],
  resources: [
    {
      title: "Optimistic Locking in JPA",
      url: "https://www.baeldung.com/jpa-optimistic-locking",
      resourceType: "ARTICLE",
      sourceName: "Baeldung",
      durationLabel: "10 min read",
      topicFocus: "@Version, OptimisticLockException",
    },
    {
      title: "Pessimistic Locking in JPA",
      url: "https://www.baeldung.com/jpa-pessimistic-locking",
      resourceType: "ARTICLE",
      sourceName: "Baeldung",
      durationLabel: "10 min read",
      topicFocus: "PESSIMISTIC_WRITE, lock timeouts",
    },
    {
      title: "Using @Transactional: propagation, isolation & rollback rules",
      url: "https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/annotations.html",
      resourceType: "ARTICLE",
      sourceName: "Spring Framework Docs",
      durationLabel: "15 min read",
      topicFocus: "Proxy mode, rollback rules",
    },
    {
      title: "PostgreSQL: Explicit Locking (row-level locks, FOR UPDATE)",
      url: "https://www.postgresql.org/docs/current/explicit-locking.html",
      resourceType: "ARTICLE",
      sourceName: "PostgreSQL Docs",
      durationLabel: "15 min read",
      topicFocus: "Row locks, deadlocks",
    },
    {
      title: "How to do distributed locking (Redlock critique, fencing tokens)",
      url: "https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html",
      resourceType: "ARTICLE",
      sourceName: "Martin Kleppmann",
      durationLabel: "20 min read",
      topicFocus: "Distributed locks done right",
    },
    {
      title: "Spring @Transactional & locking deep dive (search)",
      url: yt("Laurentiu Spilca Spring transactions"),
      resourceType: "YOUTUBE",
      sourceName: "Laurentiu Spilca",
      durationLabel: "~45 min",
      topicFocus: "Transactions, propagation, proxies",
    },
  ],
};

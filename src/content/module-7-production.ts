import { type SeedModule, yt } from "./types";

export const module7: SeedModule = {
  id: 7,
  slug: "caching-testing-production",
  orderIndex: 7,
  title: "Caching, Testing & Production Readiness",
  summary:
    "Cache movie listings and show schedules in Redis without serving stale seat maps. Prove booking logic with JUnit 5 + Mockito and real-Postgres Testcontainers tests, and run it with Actuator health checks and Micrometer metrics.",
  fileName: "booking/catalog/ShowScheduleService.java",
  lesson: {
    problem: `It's launch day. The "Now Showing" page gets 100 times more traffic than checkout, and the database is close to its limit. A fix to the seat-locking code also has to go out this afternoon.

**What the business needs**

- Browsing stays fast during a spike and doesn't take checkout down with it.
- A cancelled or newly added show appears within minutes at most.
- Nobody is ever sold a seat because of old data.
- The team can deploy on launch day and know quickly if something is wrong.

**What makes it hard**

- A cache is a second copy of the data, and it can disagree with the first.
- Locking bugs only appear when many requests run at once, against the real database.`,
    naive: `Put \`@Cacheable\` on the busy methods, and test with an in-memory database because it's fast:

\`\`\`java
@Service
public class ShowScheduleService {

    @Cacheable("schedules")
    public List<Show> schedule(long movieId, String city) {     // JPA entities
        return shows.findSchedule(movieId, city);
    }

    @Cacheable("seatMaps")
    public List<ShowSeat> seatMap(long showId) {                // seat status!
        return seats.findByShowId(showId);
    }

    public Show scheduleNewShow(ScheduleShowCommand cmd) {
        return shows.save(cmd.toEntity());
    }
}

@DataJpaTest                       // replaces the database with in-memory H2
class SeatHoldTest {
    @Test void holdsASeat() { /* one user, one seat */ }
}
\`\`\`

**Why it looks right:** two annotations make the pages many times faster, and the test suite is green in seconds.`,
    failure: `| Time | Event | What users see |
|---|---|---|
| 12:00 | The seat map for show 42 is cached | F7 is free |
| 12:01 | Asha books F7. The cache isn't told | F7 is **still free** |
| 12:02 | Hundreds of people choose F7 and get an error | "This site is broken" |
| 12:10 | A manager adds a late show | It doesn't appear |
| Tomorrow | Spring's Redis cache has **no expiry by default** | It still doesn't appear |

If the booking code reads that cached seat map to decide whether a seat is free, it isn't just a confusing page any more. The decision is made on old data.

### The tests were green because they tested something else

- H2 is a different database. Its locking behaviour and error codes differ from PostgreSQL's.
- One user holding one seat can't reveal a race condition.
- Caching was never tested, so nobody noticed that nothing removes old entries.

**Root cause:** the cache was added for speed without asking how old each piece of data may be. The tests were chosen for speed without asking whether they could fail for the reasons production does.`,
    improved: `Decide per piece of data how old it's allowed to be, then test the risky parts for real:

| Failure | Fix |
|---|---|
| Old seat status | Never cached for decisions. Holds always go to PostgreSQL |
| A new show doesn't appear | \`@CacheEvict\` on the write, plus a TTL as a safety net |
| Entries that live forever | A TTL per cache in \`CacheConfig\` |
| Cached JPA entities | Cache \`ShowSummary\` records |
| Many misses at once when an entry expires | \`sync = true\`: one load per instance |
| Tests that can't fail | Testcontainers with real PostgreSQL, and 50 threads after one seat |
| Problems found by customers | Micrometer counters for confirmations and hold conflicts |

The project code has one test of each kind. Ask of each: *which bug would this catch that the others wouldn't?*`,
    tradeoffs: `| Approach | Choose it when | Avoid it when |
|---|---|---|
| **Redis cache** | Several servers share the data and the TTL is minutes | The data drives a booking or payment decision |
| **In-process cache (Caffeine)** | Small data that rarely changes, such as theater details | Every server must see a change at the same moment |
| **CDN / HTTP caching** | Public pages that are the same for everyone | Personalised responses |
| **No cache, better index** | One slow query is the real problem. **Try this first** | Reads really do outgrow the database |

| Test type | Best at | Can't tell you |
|---|---|---|
| **Unit** | Business rules and edge cases, in milliseconds | Whether the SQL, the JSON or the wiring works |
| **Slice** (\`@WebMvcTest\`) | Status codes, validation, JSON | Anything below the controller |
| **Integration** (Testcontainers) | Locks, constraints, migrations | Much about small rules, for the time it takes |

### Costs to know about

- Every cache needs an owner for one question: *what removes this entry when the data changes?*
- Decide what happens when Redis is down. By default the cache error reaches the user. A \`CacheErrorHandler\` can fall back to the database, which then takes the full load.
- Container tests need Docker in CI and take longer. Keep them for behaviour only the real database has.`,
    exercise: {
      brief: `**The task:** cache the "Now Showing" list per city, and make sure a newly scheduled show appears straight away.

There's a trap: if you evict **before** the transaction commits, another request can reload the old list and put it straight back.`,
      acceptanceCriteria: [
        `A second request for the same city is served from Redis.`,
        `\`Mumbai\` and \`mumbai\` share one cache entry.`,
        `Scheduling a show in Mumbai clears Mumbai's entry and leaves Pune's alone.`,
        `Eviction happens **after** the commit, and not at all if the transaction rolls back.`,
        `Entries expire after 10 minutes even if an eviction is missed.`,
        `An integration test using real PostgreSQL and Redis proves the new show appears.`,
      ],
      starterCode: `public record NowShowing(long movieId, String title, String language) {}
public record ShowScheduled(String city) {}

@Service
public class NowShowingService {
    // TODO: cache per city
    public List<NowShowing> in(String city) {
        return movies.findNowShowing(city);
    }
}

@Service
public class ShowSchedulingService {
    @Transactional
    public void schedule(ScheduleShowCommand cmd) {
        shows.save(cmd.toEntity());
        // TODO: how does the cache find out?
    }
}

@SpringBootTest
@Testcontainers
class NowShowingCacheIT {
    // TODO: PostgreSQL and Redis containers
    // TODO: read, schedule a show, read again
}`,
      hints: [
        `The key can be an expression: \`key = "#city.toLowerCase()"\`. Use the same expression, or an already lowercased value, when you evict.`,
        `You met the tool for "only after commit" in module 6: publish an event inside the transaction and handle it with \`@TransactionalEventListener\`.`,
        `Don't put \`@Transactional\` on the test. It would wrap everything in one transaction that is rolled back at the end, so the commit never happens and neither does the eviction.`,
      ],
      solution: `\`\`\`java
@Cacheable(cacheNames = "nowShowing", key = "#city.toLowerCase()", sync = true)
public List<NowShowing> in(String city) {
    return movies.findNowShowing(city);
}

@Transactional
public void schedule(ScheduleShowCommand cmd) {
    shows.save(cmd.toEntity());
    events.publishEvent(new ShowScheduled(cmd.city()));
}

@Component
class NowShowingCacheEvictor {
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    @CacheEvict(cacheNames = "nowShowing", key = "#event.city().toLowerCase()")
    public void onScheduled(ShowScheduled event) {}
}
\`\`\`

The 10-minute TTL for \`nowShowing\` is already in the project's \`CacheConfig\`. Give it the same JSON serializer as \`showSchedules\`.

\`\`\`java
@SpringBootTest
@Testcontainers
class NowShowingCacheIT {
    @Container @ServiceConnection
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17-alpine");

    @Container @ServiceConnection(name = "redis")
    static GenericContainer<?> redis = new GenericContainer<>("redis:7-alpine").withExposedPorts(6379);

    @Autowired NowShowingService nowShowing;
    @Autowired ShowSchedulingService scheduling;
    @Autowired CacheManager caches;

    @Test
    void newShowAppearsAndOtherCitiesStayCached() {
        assertThat(nowShowing.in("Mumbai")).isEmpty();
        nowShowing.in("Pune");
        assertThat(caches.getCache("nowShowing").get("mumbai")).isNotNull();   // cached

        scheduling.schedule(aShowIn("Mumbai"));

        assertThat(caches.getCache("nowShowing").get("mumbai")).isNull();      // evicted
        assertThat(caches.getCache("nowShowing").get("pune")).isNotNull();     // untouched
        assertThat(nowShowing.in("mumbai")).hasSize(1);                        // fresh
    }
}
\`\`\`

\`aShowIn(...)\` is a small helper you write to build a valid command. The database query should ignore case too, or the shared cache entry would depend on who asked first.

**What's still possible:** a request that read the old list just before the commit can store it just after the eviction. The window is tiny, and the TTL limits how long the old list survives. That's the reason to keep both.

**Go further:** Redis goes down on launch day. Should "Now Showing" fail, or query the database directly? What does each choice do to checkout?`,
    },
  },
  conceptMarkdown: `Launch day: the "Now Showing" page gets **100× more reads** than any booking endpoint. Caching keeps the database alive, and tests let you deploy the seat-locking code at 6pm on a Thursday without worrying.

\`\`\`diagram
---
title: What to cache (and what never to)
---
flowchart TD
  q{What is the data used for?}
  q -->|browsing| yes
  q -->|booking or payment decision| no
  q -->|seat map for display| map["TTL of 2–5 s or none<br/>surface conflicts as 409 at hold time"]
  subgraph yes ["Cache in Redis with a TTL"]
    direction TB
    n["movies:now-showing:{city} — 10 min"]
    s["shows:{movieId}:{city}:{date} — 5 min"]
    t["theater:{id} — 1 hr"]
  end
  subgraph no ["Never cache: always hit Postgres"]
    direction TB
    h[seat status for a hold or booking]
    p[payment and booking state]
    c[anything behind a conditional update]
  end
\`\`\`

## Redis caching with Spring Cache

Turn on \`@EnableCaching\` and add \`spring-boot-starter-data-redis\`. Then:

- \`@Cacheable(cacheNames = "showSchedules", key = "#movieId + ':' + #city + ':' + #date")\`: return the cached value if present, otherwise call the method and store the result.
- \`@CacheEvict\` / \`@CachePut\`: when an admin schedules or cancels a show, evict the affected keys. **No eviction means stale schedules.**
- Configure a TTL per cache with \`RedisCacheManagerBuilderCustomizer\`, and serialize values as **JSON** rather than JDK serialization.
- Cache **DTO records**, never JPA entities: lazy proxies fail outside the session and tie your cache format to your schema.
- Cache stampede: when a hot key expires, thousands of requests miss at once. \`@Cacheable(sync = true)\` makes concurrent misses wait for one loader *per instance*. Add TTL jitter so keys don't all expire together.

Caching is also proxy-based. A self-invoked \`@Cacheable\` method is never cached.

## Unit tests: JUnit 5 + Mockito

Test \`BookingService\` rules in milliseconds with no Spring context. Mock the repositories and payment client, then check behaviour: "if a seat is already held, throw \`SeatAlreadyBookedException\` and never call the payment gateway". Use \`@ExtendWith(MockitoExtension.class)\`, \`@Mock\`, \`@InjectMocks\`, \`verify(..., never())\` and \`ArgumentCaptor\`. Mockito returns \`Optional.empty()\` for unstubbed \`Optional\` methods and empty collections for collection methods, so a forgotten stub fails *quietly*.

## Slice tests & @MockitoBean

\`@WebMvcTest(BookingController.class)\` starts just the MVC layer (in Boot 4 it comes from the \`spring-boot-starter-webmvc-test\` starter) so you can check status codes, JSON and validation. Replace beans in the context with **\`@MockitoBean\`**. The old \`@MockBean\` was deprecated in Boot 3.4 and removed in Boot 4. \`@DataJpaTest\` starts just JPA. Point it at a real Postgres container instead of H2.

## Integration tests with Testcontainers

H2 doesn't behave like PostgreSQL: \`FOR UPDATE SKIP LOCKED\`, \`jsonb\`, its locking behaviour and its error codes all differ. **Testcontainers** starts a real \`postgres:17\` in Docker. \`@ServiceConnection\` wires the datasource automatically, with no \`@DynamicPropertySource\` boilerplate. The test that matters most here is a **concurrency test**: 50 threads try to book the same seat, and exactly one succeeds.

## Actuator, metrics & health

\`spring-boot-starter-actuator\` gives you \`/actuator/health\` (with \`liveness\` and \`readiness\` groups for Kubernetes probes), \`/actuator/metrics\` and \`/actuator/prometheus\`. Only \`health\` is exposed over HTTP by default. Expose the others deliberately and secure them. Add **business metrics** with Micrometer, such as \`bookings.confirmed\`, \`seat.hold.conflicts\` and \`payment.webhook.duplicates\`, and alert on the conflict rate during a launch. A custom \`HealthIndicator\` can report the payment gateway as degraded without failing readiness.
`,
  javaCodeSnippet: `package com.cinebook.booking.catalog;

import org.springframework.cache.annotation.*;
import org.springframework.stereotype.Service;
import java.time.LocalDate;
import java.util.List;

// ---- catalog/ShowScheduleService.java ---------------------------------
@Service
public class ShowScheduleService {

    private final ShowRepository shows;
    public ShowScheduleService(ShowRepository shows) { this.shows = shows; }

    @Cacheable(cacheNames = "showSchedules", key = "#movieId + ':' + #city + ':' + #date", sync = true)
    public List<ShowSummary> schedule(long movieId, String city, LocalDate date) {
        return shows.findSchedule(movieId, city, date).stream()
                .map(ShowSummary::from)                     // cache DTO records, never entities
                .toList();
    }

    @CacheEvict(cacheNames = "showSchedules", key = "#cmd.movieId() + ':' + #cmd.city() + ':' + #cmd.date()")
    public ShowSummary scheduleNewShow(ScheduleShowCommand cmd) {
        return ShowSummary.from(shows.save(cmd.toEntity()));
    }
}

// ---- config/CacheConfig.java ------------------------------------------
@Configuration
@EnableCaching
class CacheConfig {
    @Bean
    RedisCacheManagerBuilderCustomizer ttls() {
        return builder -> builder
            .withCacheConfiguration("showSchedules", RedisCacheConfiguration.defaultCacheConfig()
                .entryTtl(Duration.ofMinutes(5))
                .serializeValuesWith(SerializationPair.fromSerializer(new GenericJacksonJsonRedisSerializer())))
            .withCacheConfiguration("nowShowing", RedisCacheConfiguration.defaultCacheConfig()
                .entryTtl(Duration.ofMinutes(10)));
    }
}

// ---- test: BookingServiceTest.java (unit, no Spring) -------------------
@ExtendWith(MockitoExtension.class)
class BookingServiceTest {

    @Mock ShowSeatRepository seats;
    @Mock PaymentClient payments;
    @InjectMocks BookingService bookingService;

    @Test
    void rejectsAlreadyHeldSeatAndNeverCharges() {
        when(seats.holdIfAvailable(anyCollection(), any(), anyString())).thenReturn(0);   // 0 rows: taken

        assertThatThrownBy(() -> bookingService.hold(42L, List.of(7L), "user-1"))
                .isInstanceOf(SeatAlreadyBookedException.class);

        verify(payments, never()).charge(any());
    }
}

// ---- test: BookingControllerTest.java (web slice) ----------------------
@WebMvcTest(BookingController.class)
class BookingControllerTest {

    @Autowired MockMvcTester mvc;
    @MockitoBean BookingService bookingService;           // replaces @MockBean (removed in Boot 4)

    @Test
    void returns409WhenSeatTaken() {
        when(bookingService.confirmBooking(anyLong(), anyList(), anyString()))
                .thenThrow(new SeatAlreadyBookedException(List.of("F7")));

        assertThat(mvc.post().uri("/api/shows/42/bookings")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"seatNumbers":["F7"],"holdToken":"t-1"}"""))
            .hasStatus(HttpStatus.CONFLICT)
            .bodyJson().extractingPath("$.seatNumbers[0]").isEqualTo("F7");
    }
}

// ---- test: SeatBookingConcurrencyIT.java (real Postgres) ---------------
@SpringBootTest
@Testcontainers
class SeatBookingConcurrencyIT {

    @Container @ServiceConnection
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17-alpine");

    @Autowired SeatHoldService holds;

    @Test
    void exactlyOneOf50ConcurrentUsersGetsTheLastSeat() throws Exception {
        long showId = 1L, seatId = 99L;
        var successes = new AtomicInteger();
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            var start = new CountDownLatch(1);
            for (int i = 0; i < 50; i++) {
                String user = "user-" + i;
                executor.submit(() -> {
                    start.await();
                    try { holds.hold(showId, List.of(seatId), user); successes.incrementAndGet(); }
                    catch (SeatAlreadyBookedException expected) { }
                    return null;
                });
            }
            start.countDown();                              // release all 50 at once
        }                                                   // close() waits for all tasks
        assertThat(successes.get()).isEqualTo(1);
    }
}

// ---- observability: BookingMetrics.java -------------------------------
@Component
class BookingMetrics {
    private final Counter confirmed, conflicts;
    BookingMetrics(MeterRegistry registry) {
        this.confirmed = Counter.builder("bookings.confirmed").register(registry);
        this.conflicts = Counter.builder("seat.hold.conflicts").register(registry);
    }
    void bookingConfirmed() { confirmed.increment(); }
    void holdConflict()     { conflicts.increment(); }
}
// application.yaml
//   management.endpoints.web.exposure.include: health,info,prometheus
//   management.endpoint.health.probes.enabled: true
`,
  quiz: [
    {
      questionText:
        "A theater admin schedules a new 11pm show for \"Dune 3\" in Pune. For the next 5 minutes, users don't see it. What's missing?",
      codeSnippet: `@Cacheable(cacheNames = "showSchedules", key = "#movieId + ':' + #city + ':' + #date")
public List<ShowSummary> schedule(long movieId, String city, LocalDate date) { ... }

public ShowSummary scheduleNewShow(ScheduleShowCommand cmd) { return ...save(...); }`,
      options: [
        "@Transactional on scheduleNewShow",
        "A matching @CacheEvict (or @CachePut) on scheduleNewShow for that movie/city/date key",
        "sync = true on @Cacheable",
        "Nothing: Redis invalidates automatically when Postgres changes",
      ],
      correctOptionIndex: 1,
      explanation:
        "The cache knows nothing about database writes. Until the 5-minute TTL expires, it serves the old list unless the write path evicts the key. `@Transactional` controls DB atomicity, not cache freshness. `sync = true` only collapses concurrent misses. Redis has no link to Postgres.",
    },
    {
      questionText:
        "In a `@WebMvcTest(BookingController.class)` test on Spring Boot 4, how should you provide BookingService?",
      options: [
        "@Mock BookingService bookingService;",
        "@MockitoBean BookingService bookingService;",
        "@MockBean BookingService bookingService;",
        "@Autowired BookingService bookingService; because the slice includes services",
      ],
      correctOptionIndex: 1,
      explanation:
        "`@MockitoBean` (Spring Framework 6.2+) puts a Mockito mock into the ApplicationContext so the controller gets it. A plain `@Mock` creates a mock the context never sees, so startup fails because no BookingService bean exists. `@MockBean` was deprecated in Boot 3.4 and removed in Boot 4. @WebMvcTest doesn't scan @Service beans.",
    },
    {
      questionText:
        "Predict the result. The service calls `seatRepository.findByIdForUpdate(7L)`, which returns `Optional<ShowSeat>`. The test only stubs `findById(7L)`.",
      codeSnippet: `when(seatRepository.findById(7L)).thenReturn(Optional.of(availableSeat));

// inside BookingService.hold():
ShowSeat seat = seatRepository.findByIdForUpdate(7L)
        .orElseThrow(() -> new SeatNotFoundException(7L));`,
      options: [
        "NullPointerException: the unstubbed method returns null",
        "SeatNotFoundException: Mockito returns Optional.empty() for unstubbed Optional methods",
        "The stub for findById is used because the arguments match",
        "Mockito fails the test with UnnecessaryStubbingException before hold() runs",
      ],
      correctOptionIndex: 1,
      explanation:
        "Mockito's default answer returns 'empty' values: `Optional.empty()`, empty collections, 0 and false, never null for these types. So the code takes the orElseThrow branch. Stubs are per method, so a findById stub doesn't apply to findByIdForUpdate. With MockitoExtension's strict stubs you *will* see UnnecessaryStubbingException, but only after the test finishes, and it reports the unused findById stub.",
    },
    {
      questionText:
        "Why use Testcontainers (real PostgreSQL) instead of H2 for the seat-locking integration tests?",
      options: [
        "H2 can't run in CI",
        "Testcontainers tests run faster than H2",
        "The code relies on Postgres-specific behaviour (FOR UPDATE SKIP LOCKED, jsonb, isolation semantics, error codes) that H2 doesn't reproduce, so H2 can pass while production fails",
        "Spring Boot 4 removed H2 support",
      ],
      correctOptionIndex: 2,
      explanation:
        "Concurrency correctness depends on the real engine's locking and MVCC behaviour. H2's compatibility modes only imitate syntax. H2 runs fine in CI and starts faster than a container. The reason to use Testcontainers is fidelity, not speed. H2 is still supported.",
    },
    {
      questionText:
        "You add spring-boot-starter-actuator with no other configuration. Which endpoint can you reach over HTTP?",
      options: [
        "All endpoints, including /actuator/env and /actuator/heapdump",
        "Only /actuator/health",
        "None, until you add Spring Security",
        "/actuator/health and /actuator/metrics",
      ],
      correctOptionIndex: 1,
      explanation:
        "By default only `health` is exposed over HTTP. Exposing env, heapdump and similar endpoints could leak secrets, so you opt in with `management.endpoints.web.exposure.include` and should secure them. Actuator works without Spring Security. metrics isn't exposed by default.",
    },
  ],
  resources: [
    {
      title: "Spring Boot Caching reference (Redis provider)",
      url: "https://docs.spring.io/spring-boot/reference/io/caching.html",
      resourceType: "ARTICLE",
      sourceName: "Spring Boot Docs",
      durationLabel: "12 min read",
      topicFocus: "@Cacheable, Redis cache manager",
    },
    {
      title: "Testcontainers support in Spring Boot (@ServiceConnection)",
      url: "https://docs.spring.io/spring-boot/reference/testing/testcontainers.html",
      resourceType: "ARTICLE",
      sourceName: "Spring Boot Docs",
      durationLabel: "10 min read",
      topicFocus: "Integration testing with real Postgres",
    },
    {
      title: "Actuator Endpoints (health groups, probes, exposure)",
      url: "https://docs.spring.io/spring-boot/reference/actuator/endpoints.html",
      resourceType: "ARTICLE",
      sourceName: "Spring Boot Docs",
      durationLabel: "15 min read",
      topicFocus: "Production readiness",
    },
    {
      title: "Spring Boot testing: unit, slice & integration (search)",
      url: yt("Dan Vega Spring Boot testing Testcontainers"),
      resourceType: "YOUTUBE",
      sourceName: "Dan Vega",
      durationLabel: "~35 min",
      topicFocus: "Testing pyramid in Spring",
    },
    {
      title: "Spring Boot caching with Redis (search)",
      url: yt("Java Brains Spring Boot Redis cache"),
      resourceType: "YOUTUBE",
      sourceName: "Java Brains",
      durationLabel: "~25 min",
      topicFocus: "Cache-aside with Redis",
    },
  ],
};

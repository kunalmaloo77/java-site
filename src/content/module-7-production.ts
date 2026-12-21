import { type SeedModule, yt } from "./types";

export const module7: SeedModule = {
  id: 7,
  slug: "caching-testing-production",
  orderIndex: 7,
  title: "Caching, Testing & Production Readiness",
  summary:
    "Cache movie listings and show schedules in Redis without serving stale seat maps. Prove booking logic with JUnit 5 + Mockito and real-Postgres Testcontainers tests, and run it with Actuator health checks and Micrometer metrics.",
  fileName: "booking/catalog/ShowScheduleService.java",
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

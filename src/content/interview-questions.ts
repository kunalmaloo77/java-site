import type { SeedInterviewQuestion } from "./types";

/**
 * Seeded interview bank. Array position determines the stable id (index + 1),
 * so append new questions at the END to keep users' saved statuses valid.
 */
export const interviewQuestions: SeedInterviewQuestion[] = [
  // ───────────────────────────── Core Java ─────────────────────────────
  {
    moduleId: 1,
    difficulty: "MEDIUM",
    category: "Core Java",
    question: "Explain how HashMap works internally. What changes when many keys collide?",
    elevatorPitch:
      "HashMap is an array of buckets. It takes the key's hashCode, mixes the high bits into the low bits, and uses `hash & (n-1)` to pick a bucket. Collisions go into a linked list, which turns into a red-black tree once a bucket holds 8 entries and the table has at least 64 slots. When size passes capacity × 0.75 the table doubles and entries are redistributed. Correctness relies on equals/hashCode being consistent and on keys not changing.",
    deepExplanation: `**Put path:** \`hash = h ^ (h >>> 16)\` spreads the high bits, because the bucket index only uses the low bits (\`index = hash & (table.length - 1)\`, and the length is always a power of two). An empty bucket gets a new node. Otherwise the map walks the chain comparing hash first, then \`==\`/\`equals\`. A match replaces the value. No match appends a node.

**Treeification (Java 8+):** when one bucket reaches \`TREEIFY_THRESHOLD = 8\` *and* the table has at least \`MIN_TREEIFY_CAPACITY = 64\` slots, the chain becomes a red-black tree, so the worst case drops from O(n) to O(log n). That protects you from hash-flooding attacks. With fewer than 64 slots the map resizes instead.

**Resize:** when size exceeds \`capacity × loadFactor\` (default 16 × 0.75 = 12), the table doubles. Because the size is a power of two, each node either stays at index \`i\` or moves to \`i + oldCap\`. One bit decides, so nothing is rehashed from scratch.

**Project tie-in:** the in-memory seat map for a screen is keyed by a \`SeatId\` **record**. Records get value-based \`equals\`/\`hashCode\` automatically and are immutable, which makes them safe keys. A mutable key whose hashCode changes after insertion ends up in the wrong bucket and can't be found.

**Not thread-safe:** concurrent \`put\` calls can lose updates. Use \`ConcurrentHashMap\` (CAS on empty bins, locks per bin) for shared state, and Redis for state shared across instances.`,
    codeSnippet: `record SeatId(long showId, String seat) {}        // immutable, value-based equals/hashCode

Map<SeatId, SeatStatus> seatMap = new HashMap<>(256); // pre-size: 200 seats / 0.75 ≈ 267 → 512 slots
seatMap.put(new SeatId(42, "F7"), SeatStatus.HELD);
seatMap.get(new SeatId(42, "F7"));                  // HELD: equal records, same bucket

// Anti-pattern: mutable key
class BadKey { String seat; public int hashCode() { return seat.hashCode(); } /* equals... */ }
BadKey k = new BadKey("F7");
map.put(k, "x");
k.seat = "F8";                                      // hash changed → entry now unreachable`,
    followupTrap:
      "\"Why is the capacity always a power of two, and what's the time complexity of get() in the worst case?\" A power of two lets `hash & (n-1)` replace the slower modulo and makes resize splitting cheap. The worst case is O(log n) because of treeification, not O(n), unless the keys aren't Comparable and all have identical hashes, where tie-breaking makes it worse.",
  },
  {
    moduleId: 1,
    difficulty: "HARD",
    category: "Core Java",
    question:
      "Java 25 virtual threads vs platform threads: would you enable them for the booking API? What are the pitfalls?",
    elevatorPitch:
      "Yes, for the I/O-bound parts. Virtual threads are cheap, JVM-scheduled threads that unmount from their carrier while they block, so thread-per-request scales to tens of thousands of concurrent calls to Postgres, Redis and the payment gateway without reactive code. In Spring Boot it's one property. The catch is that the bottleneck moves downstream. Connection pools, rate limits and pinning still matter, and virtual threads don't make CPU-bound work any faster.",
    deepExplanation: `**Platform threads** map 1:1 to OS threads (~1 MB stack, expensive context switches), so Tomcat's default pool of 200 threads caps you at about 200 in-flight blocking requests. **Virtual threads** (final in Java 21) are lightweight objects mounted on a small pool of carrier threads (a ForkJoinPool sized to the CPU count). When a virtual thread blocks on a socket, it **unmounts** and the carrier runs something else.

**Enable it:** \`spring.threads.virtual.enabled=true\`. Tomcat, \`@Async\`, \`@Scheduled\` and Kafka listeners then run on virtual threads.

**Pitfalls interviewers look for:**
- **Downstream limits:** 10,000 virtual threads still share a HikariCP pool of maybe 20 connections. Throughput is capped by the database, and threads queue on \`getConnection()\`. Size the pools on purpose, and use a \`Semaphore\` to limit calls to the payment gateway.
- **Pinning:** before JDK 24, blocking inside \`synchronized\` pinned the carrier. **JEP 491 (JDK 24)** fixed that, so on Java 25 \`synchronized\` is fine. Blocking inside native/JNI frames still pins.
- **Don't pool them.** Create one per task (\`Executors.newVirtualThreadPerTaskExecutor()\`).
- **ThreadLocal** costs memory when you have millions of threads. Prefer **ScopedValue** (final in Java 25) for request context.
- CPU-bound work, such as generating QR images, gets no speed-up.

**vs WebFlux:** virtual threads give you reactive-level scalability for I/O while keeping imperative, debuggable code with readable stack traces.`,
    codeSnippet: `# application.yaml
spring.threads.virtual.enabled: true
spring.datasource.hikari.maximum-pool-size: 30      # the real concurrency limit for DB work

// Bounding a fragile downstream even with "unlimited" threads
@Component
class PaymentClient {
    private final Semaphore permits = new Semaphore(50);   // gateway allows ~50 concurrent calls
    PaymentResult charge(ChargeRequest req) throws InterruptedException {
        permits.acquire();
        try { return http.post(req); } finally { permits.release(); }
    }
}

// Request context without ThreadLocal (Java 25, JEP 506)
static final ScopedValue<String> USER_ID = ScopedValue.newInstance();
ScopedValue.where(USER_ID, jwt.getSubject()).run(() -> bookingService.hold(showId, seats));`,
    followupTrap:
      "\"So should we raise the Hikari pool to 10,000 to match the threads?\" No. Postgres handles a few hundred connections at most, each one a process using memory. Keep the pool small, scale reads with replicas and caching, and on Neon use the pooled (PgBouncer) endpoint.",
  },
  {
    moduleId: 1,
    difficulty: "EASY",
    category: "Core Java",
    question: "Why use records for DTOs like BookingResponse, and why not for JPA entities?",
    elevatorPitch:
      "Records are concise, immutable carriers of data with value semantics. You get equals, hashCode, toString and accessors for free, which suits DTOs, events and value objects that cross API or thread boundaries. Entities need the opposite: a no-arg constructor, mutable state for dirty checking, and non-final classes Hibernate can proxy for lazy loading. Records can't offer any of those.",
    deepExplanation: `**Good fits:** API DTOs (\`SeatDto\`, \`BookingResponse\`), Kafka events (\`BookingConfirmed\`), value objects (\`SeatId\`, \`Money\`), JPQL constructor projections (\`select new ...SeatDto(...)\`) and \`@ConfigurationProperties\`. Jackson serializes and deserializes records natively.

**Gotchas:**
- They're only *shallowly* immutable. Defensively copy collections with \`List.copyOf\` in the compact constructor.
- Validation goes in the compact constructor.
- They can implement interfaces (great with sealed hierarchies) but can't extend classes.

**Why entities can't be records:** the JPA spec requires a no-arg constructor (records only have the canonical one). Hibernate mutates fields when hydrating and tracks changes (records are final with final fields). Lazy \`@ManyToOne\` needs a runtime **subclass proxy**, and records are implicitly final. Records *can* be \`@Embeddable\` in Hibernate 6.2+.`,
    codeSnippet: `public record BookingResponse(String bookingId, long showId, List<SeatDto> seats, BigDecimal total) {
    public BookingResponse {
        Objects.requireNonNull(bookingId);
        seats = List.copyOf(seats);      // immutability for collections is on you
    }
}

@Embeddable                              // OK since Hibernate 6.2
public record Money(BigDecimal amount, String currency) {}`,
    followupTrap:
      "\"Are records serializable, and can you add methods or static fields?\" They're only Serializable if declared so, and deserialization always goes through the canonical constructor, which is safer. Instance methods and static fields/methods are allowed. Extra instance fields aren't.",
  },
  {
    moduleId: 1,
    difficulty: "MEDIUM",
    category: "Core Java",
    question:
      "How would you model payment status with sealed classes and pattern matching? Why is that better than an enum or a status string?",
    elevatorPitch:
      "Make PaymentStatus a sealed interface that permits Pending, Confirmed and Failed records. Each state carries only its own data: a gateway transaction id for Confirmed, a reason and retryable flag for Failed. Pattern-matching switches over it are checked for exhaustiveness at compile time, so adding Refunded breaks the build everywhere that needs updating, instead of failing at runtime.",
    deepExplanation: `**Enum:** a closed set, but every constant has the same shape, so you end up with nullable fields (\`failureReason\` is null unless FAILED). **String:** not closed at all, and typos compile. **Sealed + records:** a closed set *and* data specific to each state, which is an algebraic data type.

**Exhaustiveness:** a \`switch\` over a sealed type with no \`default\` must cover every permitted subtype. Add \`Refunded\` and every non-exhaustive switch stops compiling. If you add a \`default\` you lose that safety net, so avoid it.

**Record patterns + guards:** \`case Failed(var reason, var retryable) when retryable -> ...\` destructures and filters in one line. \`_\` ignores components you don't need.

**Persistence:** store a discriminator column plus nullable columns (or jsonb) and map it in the repository layer. Keep the sealed type as the *domain* model.`,
    codeSnippet: `public sealed interface PaymentStatus permits Pending, Confirmed, Failed {}
public record Pending(Instant since) implements PaymentStatus {}
public record Confirmed(String gatewayTxnId) implements PaymentStatus {}
public record Failed(String reason, boolean retryable) implements PaymentStatus {}

HttpStatus toHttp(PaymentStatus s) {
    return switch (s) {                                   // compile error if a case is missing
        case Pending _                         -> HttpStatus.ACCEPTED;
        case Confirmed _                       -> HttpStatus.OK;
        case Failed(var r, var retry) when retry -> HttpStatus.SERVICE_UNAVAILABLE;
        case Failed _                          -> HttpStatus.PAYMENT_REQUIRED;
    };
}`,
    followupTrap:
      "\"What if PaymentStatus lives in a library and a client compiled against an older version gets a new subtype?\" The compiler adds a synthetic default that throws `MatchException` at runtime. Exhaustiveness is guaranteed at compile time, not across separately compiled versions.",
  },
  {
    moduleId: 1,
    difficulty: "MEDIUM",
    category: "Core Java",
    question: "ConcurrentHashMap vs Collections.synchronizedMap vs Hashtable: which would you use for an in-process seat-hold cache, and why?",
    elevatorPitch:
      "ConcurrentHashMap. synchronizedMap and Hashtable put one lock around the whole map, so every reader and writer is serialized. ConcurrentHashMap uses lock-free reads, CAS on empty bins and locking per bin, and its atomic compound operations like putIfAbsent, compute and merge remove check-then-act races. For seat holds across several instances, though, an in-process map is the wrong tool. That state belongs in Redis or Postgres.",
    deepExplanation: `**Hashtable / synchronizedMap:** every method holds the same monitor. That's correct but becomes a bottleneck under load. Iterating also needs an external \`synchronized\` block, otherwise you get \`ConcurrentModificationException\`.

**ConcurrentHashMap (Java 8+):** reads use volatile access and never lock. Writes CAS into an empty bin or lock just the bin's first node. Iterators are *weakly consistent*, so they never throw CME. It doesn't allow null keys or values, so \`get() == null\` always means "absent".

**Atomic compound operations are the real benefit:**
\`\`\`java
holds.putIfAbsent(seatId, token);          // atomic "hold if free"
counts.merge(showId, 1, Integer::sum);     // atomic increment
\`\`\`
Writing \`if (!map.containsKey(k)) map.put(k, v)\` is a race even on a ConcurrentHashMap.

**Architecture:** with N app instances behind a load balancer, each JVM has its own map, so two instances can both "hold" F7. Use Redis \`SET NX PX\` plus Postgres conditional updates (module 4). A CHM still works well for per-instance caches such as a theater metadata cache.`,
    codeSnippet: `ConcurrentMap<SeatId, String> localHolds = new ConcurrentHashMap<>();

// ✅ atomic
String existing = localHolds.putIfAbsent(seatId, holdToken);
if (existing != null) throw new SeatAlreadyBookedException(List.of(seatId.seat()));

// ❌ check-then-act race, even on ConcurrentHashMap
if (!localHolds.containsKey(seatId)) localHolds.put(seatId, holdToken);`,
    followupTrap:
      "\"Is `size()` on ConcurrentHashMap exact?\" Only approximately while there are concurrent writes. It sums striped counter cells. Use `mappingCount()` for large maps, and don't base correctness decisions on the size.",
  },
  {
    moduleId: 1,
    difficulty: "EASY",
    category: "Core Java",
    question: "What are the best practices (and anti-patterns) for using Optional in a Spring service?",
    elevatorPitch:
      "Use Optional as a return type for 'might be absent', such as repository.findById, and consume it with map, filter, orElseThrow or ifPresentOrElse, never isPresent() followed by get(). Don't use it for fields, parameters, collections or in DTOs. Prefer orElseGet over orElse when the fallback is expensive.",
    deepExplanation: `**Do:**
- \`seatRepo.findById(id).orElseThrow(() -> new SeatNotFoundException(id))\` makes the 404 path explicit.
- Chain transformations: \`.filter(Seat::isAvailable).map(SeatDto::from)\`.
- Return an empty \`List\` rather than \`Optional<List<T>>\`.

**Don't:**
- \`Optional\` fields: it isn't Serializable, adds an extra allocation, and JPA doesn't understand it.
- \`Optional\` parameters: callers can still pass \`null\`. Overload the method instead.
- \`optional.get()\` without a check. Use \`orElseThrow()\` (same behaviour, but the name says what it does).
- \`Optional.of(maybeNull)\` throws NPE. Use \`ofNullable\`.
- \`orElse(expensiveCall())\` always runs \`expensiveCall()\`.`,
    codeSnippet: `public SeatDto seatForShow(long showId, String seatNo) {
    return showSeatRepo.findByShowIdAndSeatNumber(showId, seatNo)
        .filter(ShowSeat::isAvailable)
        .map(SeatDto::from)
        .orElseThrow(() -> new SeatAlreadyBookedException(List.of(seatNo)));
}`,
    followupTrap:
      "\"What does Mockito return for an unstubbed method returning Optional?\" `Optional.empty()`, not null. A forgotten stub sends the code quietly down the 'not found' branch.",
  },

  // ───────────────────────────── Spring Boot ─────────────────────────────
  {
    moduleId: 2,
    difficulty: "MEDIUM",
    category: "Spring Boot",
    question: "How does Spring Boot auto-configuration work under the hood?",
    elevatorPitch:
      "@SpringBootApplication includes @EnableAutoConfiguration, which imports AutoConfigurationImportSelector. That reads the candidate classes listed in META-INF/spring/…AutoConfiguration.imports from every jar on the classpath. Each one is a @Configuration guarded by @Conditional annotations (class on classpath, bean missing, property set), so it only contributes beans when it applies and backs off when you define your own. You can see every decision in the conditions report.",
    deepExplanation: `**Step by step:**
1. \`@SpringBootApplication\` = \`@SpringBootConfiguration\` + \`@ComponentScan\` + \`@EnableAutoConfiguration\`.
2. \`@EnableAutoConfiguration\` → \`@Import(AutoConfigurationImportSelector.class)\` (a \`DeferredImportSelector\`, so it runs **after** your own configuration is processed).
3. It loads the class names from \`META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports\` in every jar. In **Boot 4** auto-configuration is split into per-technology modules (\`spring-boot-jdbc\`, \`spring-boot-data-redis\`, ...), so the classpath decides what's even a candidate.
4. Each candidate is filtered by conditions: \`@ConditionalOnClass(DataSource.class)\`, \`@ConditionalOnMissingBean\`, \`@ConditionalOnProperty\`, \`@ConditionalOnWebApplication\`, ... Ordering comes from \`@AutoConfiguration(after = ...)\`.
5. \`@ConditionalOnMissingBean\` is how **back-off** works. Define your own \`ObjectMapper\` or \`DataSource\` and Boot's default steps aside.

**In the project:** adding \`spring-boot-starter-data-redis\` puts Lettuce on the classpath, so \`DataRedisAutoConfiguration\` creates a \`LettuceConnectionFactory\` and \`StringRedisTemplate\` from \`spring.data.redis.*\` properties. Add \`@EnableCaching\` and you get a \`RedisCacheManager\`, with no XML and no factory code.

**Debugging:** run with \`--debug\` to print the *Condition Evaluation Report* (positive and negative matches), or call \`/actuator/conditions\`. To turn one off: \`spring.autoconfigure.exclude\`.`,
    codeSnippet: `// A custom starter's auto-configuration (e.g. a shared "cinebook-payments" library)
@AutoConfiguration(after = DataSourceAutoConfiguration.class)
@ConditionalOnClass(RazorpayClient.class)
@EnableConfigurationProperties(PaymentProperties.class)
public class PaymentAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean                       // app can override with its own bean
    @ConditionalOnProperty(prefix = "cinebook.payments", name = "enabled", matchIfMissing = true)
    PaymentGateway paymentGateway(PaymentProperties props) {
        return new RazorpayGateway(props.keyId(), props.keySecret());
    }
}

// src/main/resources/META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports
// com.cinebook.payments.autoconfigure.PaymentAutoConfiguration`,
    followupTrap:
      "\"Why shouldn't an auto-configuration class be picked up by component scanning?\" It would be registered early, as ordinary configuration, so its @ConditionalOnMissingBean checks run before the user's beans exist and back-off breaks. Auto-configurations must only be loaded through the imports file, which is deferred.",
  },
  {
    moduleId: 2,
    difficulty: "EASY",
    category: "Spring Boot",
    question: "Walk me through the Spring bean lifecycle and scopes. Where would you warm the show-schedule cache?",
    elevatorPitch:
      "Spring instantiates the bean, injects dependencies, calls the Aware callbacks, then BeanPostProcessors before init, then @PostConstruct, then the post-processors after init, which is where AOP proxies are created. The bean is used, and @PreDestroy runs at shutdown. Singleton is the default scope. Prototype, request and session also exist. I'd warm caches on ApplicationReadyEvent rather than in @PostConstruct, because proxies such as @Transactional aren't guaranteed to be ready yet.",
    deepExplanation: `**Order:** constructor → field/setter injection → \`BeanNameAware\`/\`ApplicationContextAware\` → \`BeanPostProcessor#postProcessBeforeInitialization\` → \`@PostConstruct\` → \`InitializingBean#afterPropertiesSet\` → custom \`initMethod\` → \`postProcessAfterInitialization\` (**proxy created here**) → in use → \`@PreDestroy\` → \`DisposableBean#destroy\`.

**Scopes:** \`singleton\` (one per container, must be thread-safe and stateless), \`prototype\` (new instance per lookup, Spring doesn't destroy it), \`request\`/\`session\` (web, injected through scoped proxies).

**Why not warm a cache in @PostConstruct?** At that point *this* bean's proxy doesn't exist yet. Calling \`this.loadSchedule()\` there runs without \`@Transactional\`/\`@Cacheable\`, and other beans may not be fully initialized. Listen for \`ApplicationReadyEvent\` instead, after the context has fully started, or use a \`SmartLifecycle\`.

**Prototype-in-singleton trap:** a prototype injected into a singleton is created once. Use \`ObjectProvider<T>\`.`,
    codeSnippet: `@Component
class ScheduleCacheWarmer {
    private final ShowScheduleService schedules;   // proxied (@Cacheable)
    ScheduleCacheWarmer(ShowScheduleService schedules) { this.schedules = schedules; }

    @EventListener(ApplicationReadyEvent.class)
    void warm() {
        topCities().forEach(city -> schedules.nowShowing(city, LocalDate.now()));  // goes through proxy
    }
}`,
    followupTrap:
      "\"Is a singleton bean a singleton per JVM?\" No, one per ApplicationContext. Two contexts (for example a parent and child, or test contexts) give two instances.",
  },
  {
    moduleId: 2,
    difficulty: "EASY",
    category: "Spring Boot",
    question: "Constructor injection vs field injection: which do you use and why?",
    elevatorPitch:
      "Constructor injection. Dependencies can be final, so the object is immutable and never half-built. They're visible in the signature, so ten parameters is an obvious design smell. Tests can just call new BookingService(mockRepo, mockGateway) without Spring or reflection. Field injection hides dependencies and needs the container or reflection to test.",
    deepExplanation: `- **Immutability and safety:** \`private final\` fields are set exactly once, and a missing bean fails at startup.
- **Testability:** plain unit tests with no \`@SpringBootTest\` and no \`ReflectionTestUtils\`.
- **Circular dependencies show up:** with constructors, A ↔ B fails fast (\`BeanCurrentlyInCreationException\`). Spring Boot has rejected circular references by default since 2.6. Field injection used to hide them.
- **Single constructor:** no \`@Autowired\` needed (since Spring 4.3).
- **Optional dependencies:** use \`ObjectProvider<T>\` or \`Optional<T>\` parameters.
- **Setter injection** is for truly optional, reconfigurable dependencies. That's rare.`,
    codeSnippet: `@Service
public class BookingService {
    private final ShowSeatRepository seats;
    private final PaymentGateway gateway;
    private final ApplicationEventPublisher events;

    public BookingService(ShowSeatRepository seats,
                          @Qualifier("razorpay") PaymentGateway gateway,
                          ApplicationEventPublisher events) {
        this.seats = seats; this.gateway = gateway; this.events = events;
    }
}

// Test: no Spring needed
var service = new BookingService(mock(ShowSeatRepository.class), fakeGateway, e -> {});`,
    followupTrap:
      "\"How do you fix a genuine circular dependency between BookingService and PaymentService?\" Redesign it: extract the shared logic into a third bean, or decouple with events. `@Lazy` on one parameter (a proxy) is a band-aid, not a fix.",
  },
  {
    moduleId: 2,
    difficulty: "MEDIUM",
    category: "Spring Boot",
    question: "How do you design consistent error responses for the booking API, e.g. when a seat is already booked?",
    elevatorPitch:
      "One @RestControllerAdvice maps domain exceptions to HTTP statuses and returns RFC 9457 ProblemDetail: SeatAlreadyBookedException to 409, HoldExpiredException to 410, validation errors to 400 with field details, and anything unknown to 500 without leaking stack traces. Each response has a stable type URI and custom properties such as the conflicting seat numbers, so the frontend can highlight them.",
    deepExplanation: `**Why ProblemDetail:** it's a standard shape (\`type\`, \`title\`, \`status\`, \`detail\`, \`instance\`, plus extensions), so clients write one error parser. Enable built-in handling for Spring MVC exceptions with \`spring.mvc.problemdetails.enabled=true\`, or extend \`ResponseEntityExceptionHandler\`.

**Mapping for the booking domain:**
| Exception | Status | Why |
|---|---|---|
| \`MethodArgumentNotValidException\` | 400 | bad seat format, too many seats |
| \`SeatAlreadyBookedException\` | 409 Conflict | the resource state conflicts with the request |
| \`HoldExpiredException\` | 410 Gone | the hold token no longer exists |
| \`ObjectOptimisticLockingFailureException\` | 409 | lost a race; the client should refresh the seat map |
| \`AccessDeniedException\` | 403 | admin of another theater |
| anything else | 500 | log with a trace id, return a generic message |

**Most specific handler wins.** Never return \`e.getMessage()\` from unexpected exceptions, because it can leak SQL or internals.`,
    codeSnippet: `@RestControllerAdvice
class ApiErrors extends ResponseEntityExceptionHandler {

    @ExceptionHandler(SeatAlreadyBookedException.class)
    ProblemDetail seatTaken(SeatAlreadyBookedException ex) {
        var pd = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, "One or more seats were just booked by someone else.");
        pd.setType(URI.create("https://cinebook.dev/problems/seat-already-booked"));
        pd.setProperty("seatNumbers", ex.seatNumbers());   // frontend highlights these
        return pd;
    }

    @ExceptionHandler(ObjectOptimisticLockingFailureException.class)
    ProblemDetail lostRace() {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, "Seat map changed, please refresh.");
    }
}`,
    followupTrap:
      "\"Should a seat conflict be 409 or 400?\" 409. The request is well-formed, but it conflicts with the current state of the resource. 400 means the client sent something invalid and shouldn't retry unchanged.",
  },
  {
    moduleId: 2,
    difficulty: "MEDIUM",
    category: "Spring Boot",
    question:
      "How do Spring AOP proxies work, and why do @Transactional, @Async and @Cacheable silently fail on self-invocation?",
    elevatorPitch:
      "Spring wraps a bean in a proxy, either a JDK dynamic proxy for interfaces or a CGLIB subclass, which is Boot's default. The proxy runs the advice (start a transaction, submit to an executor, check the cache) and then delegates to the real object. A call like this.method() from inside the bean goes straight to the target and skips the proxy, so no advice runs. Fix it by moving the method to another bean, injecting the proxy, or using TransactionTemplate.",
    deepExplanation: `**Creation:** \`AbstractAutoProxyCreator\` (a BeanPostProcessor) replaces the bean with a proxy in \`postProcessAfterInitialization\`. Other beans get the *proxy* injected.

\`\`\`
caller ──► [Proxy: TransactionInterceptor] ──► target.confirmBooking()
                                                 └─ this.reserveSeats()   ← direct call, no proxy
\`\`\`

**Limits:**
- Self-invocation bypasses the proxy.
- **private** methods can't be intercepted. Since Spring 6, protected and package-private methods *can* be with CGLIB proxies, but public is still the safe choice.
- \`final\` methods and classes can't be overridden by CGLIB.
- Calls made during construction or \`@PostConstruct\` happen before the proxy exists.

**Fixes, best first:** split responsibilities into separate beans (\`SeatReservationService\`), use \`TransactionTemplate\` for programmatic boundaries, self-inject with \`@Lazy\` (a smell), or use AspectJ weaving (\`mode = ASPECTJ\`) when you truly need it.`,
    codeSnippet: `@Service
class BookingService {
    private final TransactionTemplate tx;
    BookingService(PlatformTransactionManager tm) { this.tx = new TransactionTemplate(tm); }

    public BookingResponse checkout(CheckoutRequest req) {
        SeatHold hold = tx.execute(status -> reserveSeats(req));   // explicit, works internally
        PaymentResult paid = paymentClient.charge(hold);           // outside any DB transaction
        return tx.execute(status -> confirm(hold, paid));
    }
}`,
    followupTrap:
      "\"Does it matter whether the bean implements an interface?\" With JDK proxies (interface-based), casting the proxy to the concrete class fails, and methods that aren't on the interface aren't advised. Spring Boot defaults to CGLIB (`proxyTargetClass=true`), which avoids both problems.",
  },
  {
    moduleId: 5,
    difficulty: "MEDIUM",
    category: "Spring Boot",
    question: "Explain the stateless JWT authentication flow in your booking API. Where does the token get validated?",
    elevatorPitch:
      "The user logs in with email and password. AuthenticationManager checks them with BCrypt, and we return a short-lived signed access token plus a refresh token. Each later request sends Authorization: Bearer. Spring Security's BearerTokenAuthenticationFilter (from the OAuth2 resource server support) checks the signature, expiry, issuer and audience, turns the roles claim into ROLE_ authorities, and puts the Authentication in the SecurityContext. There's no session, so any instance can serve any request.",
    deepExplanation: `**Components:**
- \`SecurityFilterChain\` with \`sessionCreationPolicy(STATELESS)\` and \`oauth2ResourceServer(o -> o.jwt(...))\`.
- \`JwtDecoder\`: \`NimbusJwtDecoder\` with an RSA public key or JWKS URI (asymmetric, so services can verify without the signing secret).
- \`JwtAuthenticationConverter\`: maps \`roles: ["USER"]\` → \`ROLE_USER\`.
- \`JwtEncoder\` in the auth service issues tokens: \`sub\`, \`iss\`, \`aud\`, \`exp\` (15 min), \`roles\`, \`jti\`.

**Why prefer resource server over a hand-written \`OncePerRequestFilter\`:** it's battle-tested validation of signature, \`exp\`/\`nbf\` with clock skew, and issuer. A custom filter easily gets \`alg=none\` or claim checks wrong.

**Refresh:** the refresh token is opaque, stored hashed server-side, rotated on every use, and deleted on logout. Reuse of an old refresh token is a sign of theft, so revoke the whole token family.

**Where tokens go in the browser:** an in-memory access token plus an httpOnly SameSite refresh cookie is a common compromise. If you use cookies for auth, CSRF protection comes back.`,
    codeSnippet: `@Bean
SecurityFilterChain api(HttpSecurity http) throws Exception {
    return http
        .csrf(c -> c.disable())
        .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .authorizeHttpRequests(a -> a
            .requestMatchers("/api/auth/**").permitAll()
            .requestMatchers("/api/admin/**").hasRole("THEATER_ADMIN")
            .anyRequest().authenticated())
        .oauth2ResourceServer(o -> o.jwt(Customizer.withDefaults()))
        .build();
}

@Bean
JwtDecoder jwtDecoder(@Value("classpath:keys/public.pem") RSAPublicKey key) {
    return NimbusJwtDecoder.withPublicKey(key).build();
}`,
    followupTrap:
      "\"A user's role changes from USER to THEATER_ADMIN. When does it take effect?\" Not until a new access token is issued, because the role is baked into the existing token. That's another reason to keep access tokens short-lived, or to look up permissions server-side for sensitive actions.",
  },
  {
    moduleId: 5,
    difficulty: "MEDIUM",
    category: "Spring Boot",
    question:
      "How do you implement RBAC so ROLE_THEATER_ADMIN can schedule shows only for their own theaters?",
    elevatorPitch:
      "There are two layers. URL rules handle the coarse part: /api/admin/** needs hasRole('THEATER_ADMIN'). Method security handles ownership: @PreAuthorize calls a bean that checks the theater belongs to the authenticated admin. Roles answer 'what kind of user are you'. Ownership answers 'is this resource yours'. Skipping the second check is an IDOR vulnerability.",
    deepExplanation: `**Why roles aren't enough:** \`POST /api/admin/theaters/17/shows\` by PVR's admin with theater 17 belonging to INOX passes \`hasRole\`, and that's a broken object-level authorization bug (OWASP API #1).

**Options:**
1. \`@PreAuthorize("@theaterAccess.canManage(#theaterId, authentication)")\` is declarative and easy to test.
2. Check inside the service: \`theaterRepo.findByIdAndAdminId(id, currentUserId).orElseThrow(AccessDenied)\`. Scoping the query itself means you can't forget the check.
3. Custom \`AuthorizationManager\` for URL-level rules that need path variables.

**Enable it:** \`@EnableMethodSecurity\`. Without it, \`@PreAuthorize\` is ignored with no warning.

**Testing:** \`@WithMockUser(roles = "THEATER_ADMIN")\` plus a test proving that admin A gets **403** on theater B.`,
    codeSnippet: `@PostMapping("/api/admin/theaters/{theaterId}/shows")
@PreAuthorize("hasRole('THEATER_ADMIN') and @theaterAccess.canManage(#theaterId, authentication)")
ShowDto schedule(@PathVariable long theaterId, @Valid @RequestBody ScheduleShowRequest req) { ... }

@Component("theaterAccess")
class TheaterAccess {
    private final TheaterRepository theaters;
    TheaterAccess(TheaterRepository theaters) { this.theaters = theaters; }
    public boolean canManage(long theaterId, Authentication auth) {
        return theaters.existsByIdAndAdminUserId(theaterId, auth.getName());
    }
}`,
    followupTrap:
      "\"Should the forbidden case return 403 or 404?\" 403 is honest. 404 hides whether the theater exists, which stops attackers enumerating IDs. Many APIs return 404 for resources you don't own. Pick one and apply it consistently.",
  },
  {
    moduleId: 5,
    difficulty: "EASY",
    category: "Spring Boot",
    question: "How should user passwords be stored, and why BCrypt rather than SHA-256?",
    elevatorPitch:
      "Hash them with a slow, salted, adaptive algorithm such as BCrypt, Argon2 or scrypt, through Spring's DelegatingPasswordEncoder. SHA-256 is designed to be fast, so a GPU can try billions of guesses a second. BCrypt's work factor makes each guess expensive, and its per-hash salt defeats rainbow tables. The {bcrypt} prefix lets you migrate algorithms later.",
    deepExplanation: `- **Salt:** random per password and stored inside the hash string, so identical passwords hash differently.
- **Work factor (cost):** BCrypt's default strength is 10 (2^10 rounds). Tune it so one hash takes roughly 100ms on your hardware, and raise it as hardware gets faster.
- **Verify** with \`encoder.matches(raw, stored)\`. Never compare two fresh hashes.
- **DelegatingPasswordEncoder** stores \`{bcrypt}$2a$10$...\`. \`upgradeEncoding()\` lets you re-hash on the next successful login when you move to Argon2.
- BCrypt only uses the first 72 bytes of input. Not a problem for normal passwords, but worth knowing.
- Rate-limit login attempts and give the same error for an unknown user and a wrong password.`,
    codeSnippet: `@Bean
PasswordEncoder passwordEncoder() {
    return PasswordEncoderFactories.createDelegatingPasswordEncoder();   // default {bcrypt}
}

String stored = encoder.encode("Interstellar@2014");   // {bcrypt}$2a$10$Xb3... (random salt)
encoder.matches("Interstellar@2014", stored);         // true`,
    followupTrap:
      "\"Why not encrypt passwords so support can recover them?\" Anything that can be decrypted can be stolen along with the key. Passwords should be one-way. Support resets passwords, it never recovers them.",
  },
  {
    moduleId: 7,
    difficulty: "MEDIUM",
    category: "Spring Boot",
    question: "How would you add Redis caching to movie listings and show schedules without serving stale or wrong data?",
    elevatorPitch:
      "Use cache-aside with Spring Cache on a Redis CacheManager. Cache read-heavy, slowly changing DTOs such as now-showing by city and schedules by movie, city and date, each with a TTL. Evict with @CacheEvict when an admin schedules or cancels a show. Never cache the authoritative seat status used for hold or booking decisions. Serialize as JSON, cache records rather than entities, and protect hot keys from stampedes with sync=true and TTL jitter.",
    deepExplanation: `**Key design:** \`showSchedules::{movieId}:{city}:{date}\`. Granular keys make eviction precise.

**Freshness:**
- TTL is the safety net (5–10 minutes for schedules).
- Explicit eviction on writes: \`@CacheEvict\` on \`scheduleShow\` and \`cancelShow\`.
- If several instances also keep a local L1 cache (Caffeine), broadcast evictions over Redis pub/sub, or keep only Redis.

**Correctness boundary:** the seat map *display* can come from a very short-TTL cache. The **decision** (hold or book) always goes to Postgres with conditional updates. A stale cache can show a seat as free, but it can never sell it twice.

**Stampede:** when a hot key expires, thousands of misses hit the database at once. \`@Cacheable(sync = true)\` (one loader per JVM), random jitter on the TTL, or early refresh in the background.

**Serialization:** JDK serialization ties the cache to class versions, so use JSON. Caching JPA entities gives you \`LazyInitializationException\` and huge payloads.`,
    codeSnippet: `@Cacheable(cacheNames = "showSchedules", key = "#movieId + ':' + #city + ':' + #date", sync = true)
public List<ShowSummary> schedule(long movieId, String city, LocalDate date) { ... }

@Caching(evict = {
    @CacheEvict(cacheNames = "showSchedules", key = "#cmd.movieId() + ':' + #cmd.city() + ':' + #cmd.date()"),
    @CacheEvict(cacheNames = "nowShowing", key = "#cmd.city()")
})
public ShowSummary scheduleShow(ScheduleShowCommand cmd) { ... }`,
    followupTrap:
      "\"You evict after the DB write, but a concurrent reader reloads the old value just before your commit. Now what?\" That's the cache-aside race. Evict *after commit* (with a @TransactionalEventListener), keep TTLs short as the backstop, or use a delayed second eviction.",
  },
  {
    moduleId: 7,
    difficulty: "MEDIUM",
    category: "Spring Boot",
    question: "Describe your testing strategy for the booking service. What do you mock and what do you run for real?",
    elevatorPitch:
      "It's a pyramid. Fast JUnit 5 + Mockito unit tests cover BookingService rules, with repositories and the gateway mocked. Slice tests cover the HTTP contract (@WebMvcTest with @MockitoBean, checking 409s and validation) and JPA queries (@DataJpaTest against a Postgres Testcontainer). A few @SpringBootTest integration tests with Testcontainers cover the critical concurrency guarantee: 50 threads try to book one seat and exactly one succeeds.",
    deepExplanation: `**Unit (most tests):** \`@ExtendWith(MockitoExtension.class)\`. Verify behaviour: \"when the conditional update affects 0 rows → SeatAlreadyBookedException, and \`payments.charge\` is never called\". Use \`ArgumentCaptor\` to check the event payload.

**Web slice:** \`@WebMvcTest(BookingController.class)\` + \`MockMvcTester\` (AssertJ-style) + \`@MockitoBean\` (\`@MockBean\` was removed in Boot 4). Checks status codes, the ProblemDetail body, validation and security rules with \`@WithMockUser\`.

**JPA slice:** \`@DataJpaTest\` + \`@AutoConfigureTestDatabase(replace = NONE)\` + Postgres Testcontainer. Tests custom JPQL, \`@EntityGraph\` (assert the query count), locking queries and constraints.

**Integration:** \`@SpringBootTest\` + \`@Testcontainers\` + \`@ServiceConnection\` for Postgres and Redis. The concurrency test releases all threads at once with a \`CountDownLatch\` and asserts exactly one success and that the DB row is BOOKED once.

**Speed tips:** reuse containers across test classes (a static container, or the \`.withReuse(true)\` dev option), keep the Spring context configuration consistent so Spring's test context cache kicks in, and run unit tests in parallel.`,
    codeSnippet: `@Test
void concurrentHoldsOnSameSeat_onlyOneWins() throws Exception {
    int users = 50;
    var start = new CountDownLatch(1);
    var wins = new AtomicInteger();
    try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
        for (int i = 0; i < users; i++) {
            String u = "u" + i;
            pool.submit(() -> {
                start.await();
                try { holds.hold(SHOW, List.of(SEAT_F7), u); wins.incrementAndGet(); }
                catch (SeatAlreadyBookedException ignored) {}
                return null;
            });
        }
        start.countDown();
    }
    assertThat(wins).hasValue(1);
    assertThat(jdbc.sql("select status from show_seats where id = ?").param(SEAT_F7).query(String.class).single())
        .isEqualTo("HELD");
}`,
    followupTrap:
      "\"Why not use H2 to make the tests faster?\" H2 doesn't reproduce Postgres locking (SKIP LOCKED), MVCC isolation, jsonb or error codes. Your concurrency tests could pass on H2 and fail in production. Fidelity matters more than a few seconds of startup.",
  },
  {
    moduleId: 7,
    difficulty: "EASY",
    category: "Spring Boot",
    question: "What does production readiness mean for this service? How do you use Actuator?",
    elevatorPitch:
      "Health, metrics, logs and safe configuration. Actuator provides /actuator/health with liveness and readiness groups for Kubernetes probes, plus Micrometer metrics exported to Prometheus. I add business metrics such as bookings.confirmed, seat.hold.conflicts and webhook duplicates, use structured JSON logs with trace ids, and enable graceful shutdown. Only health and prometheus are exposed, and everything else is locked down.",
    deepExplanation: `- **Probes:** liveness answers 'is the JVM wedged?', so keep it simple and don't include the DB. Readiness answers 'can I take traffic?' and can include DB and Redis checks. Enable with \`management.endpoint.health.probes.enabled=true\`.
- **Custom HealthIndicator:** report the payment gateway as degraded without failing readiness, so a gateway outage doesn't take the browsing endpoints down too.
- **Metrics:** HTTP latency histograms (p95/p99 on \`POST /bookings\`), Hikari pool usage, JVM/GC, plus business counters. Alert on a rising hold-conflict rate or webhook failures.
- **Tracing:** Micrometer Tracing + OpenTelemetry, with the trace id propagated through Kafka headers.
- **Structured logging:** Boot 3.4+ has built-in \`logging.structured.format.console=ecs\` (or logstash).
- **Graceful shutdown:** \`server.shutdown=graceful\` lets in-flight bookings finish during a deploy.
- **Security:** \`/actuator/env\` and \`/heapdump\` leak secrets, so expose endpoints deliberately and put them behind auth or a management port.`,
    codeSnippet: `management:
  endpoints.web.exposure.include: health,info,prometheus
  endpoint.health:
    probes.enabled: true
    group.readiness.include: readinessState,db,redis
server.shutdown: graceful
logging.structured.format.console: ecs

@Component
class PaymentGatewayHealth implements HealthIndicator {
    public Health health() {
        return gateway.ping() ? Health.up().build()
                              : Health.status("DEGRADED").withDetail("gateway", "timeout").build();
    }
}`,
    followupTrap:
      "\"Should the liveness probe check the database?\" No. If the DB goes down, every pod fails liveness, Kubernetes restarts them all, and you get a restart storm that doesn't fix anything. Dependencies belong in readiness.",
  },

  // ───────────────────────────── JPA & DB ─────────────────────────────
  {
    moduleId: 3,
    difficulty: "MEDIUM",
    category: "JPA & DB",
    question: "What is the N+1 problem? How did you find and fix it in the show listings endpoint?",
    elevatorPitch:
      "Loading N shows with one query and then touching each show's lazy movie fires N extra queries. On the 'Now Showing' page that's 1 + 50 round-trips. I found it with Hibernate statistics and SQL logging, then fixed it with @EntityGraph(attributePaths = {movie, screen.theater}) or JOIN FETCH so it's a single query. I use DTO projections for read-only screens and keep batch fetching as a safety net.",
    deepExplanation: `**Detection:** \`spring.jpa.properties.hibernate.generate_statistics=true\`, SQL logging in dev, or query-count assertions in tests (datasource-proxy), so regressions fail CI. APM tools show the same query repeated in one trace.

**Fixes:**
1. **\`@EntityGraph\`** on the repository method. Declarative and works with derived queries and \`Pageable\` for to-one associations.
2. **\`JOIN FETCH\`** in JPQL for custom queries.
3. **DTO projection** (\`select new ...ShowCardDto(s.id, m.title, t.name, s.startsAt)\`) reads only the needed columns, with no entities and no dirty checking.
4. **\`hibernate.default_batch_fetch_size=50\`** turns N lazy loads into about N/50 \`IN (...)\` queries.

**Collections + pagination:** fetch-joining a collection with \`Pageable\` makes Hibernate paginate in memory (HHH90003004). Do it in two steps: page the IDs, then fetch the children \`where id in :ids\`.

**Don't** just switch to EAGER. That loads the association everywhere, including where you don't need it.`,
    codeSnippet: `public interface ShowRepository extends JpaRepository<Show, Long> {
    @EntityGraph(attributePaths = {"movie", "screen", "screen.theater"})
    Page<Show> findByScreenTheaterCityAndStartsAtBetween(String city, LocalDateTime from,
                                                          LocalDateTime to, Pageable page);

    @Query("""
        select new com.cinebook.dto.ShowCardDto(s.id, m.title, t.name, s.startsAt)
        from Show s join s.movie m join s.screen sc join sc.theater t
        where t.city = :city and s.startsAt between :from and :to
        """)
    List<ShowCardDto> cards(String city, LocalDateTime from, LocalDateTime to);
}`,
    followupTrap:
      "\"Why not just set open-in-view to true so lazy loading always works?\" OSIV keeps a connection for the whole request, including JSON serialization, and hides N+1 by letting lazy loads run in the view layer. Boot even logs a warning about it. Turn it off and fetch explicitly.",
  },
  {
    moduleId: 3,
    difficulty: "HARD",
    category: "JPA & DB",
    question:
      "Design the database schema for theaters, screens, shows and seats. How do you model seat availability per show?",
    elevatorPitch:
      "Physical layout goes in theaters → screens → seats, which rarely changes. Scheduling goes in shows, which reference a movie and a screen. Inventory goes in a show_seats table with one row per seat per show, holding status, held_until, hold_token, booking_id and version, plus a unique (show_id, seat_id). bookings and booking_seats reference it. Locking and conditional updates work on show_seats rows, so contention is per seat, never per show.",
    deepExplanation: `**Tables:**
- \`theaters(id, name, city, admin_user_id)\`, \`screens(id, theater_id, name)\`, \`seats(id, screen_id, row_label, number, category)\`
- \`movies(id, title, language, runtime_min, certificate)\`
- \`shows(id, movie_id, screen_id, starts_at, ends_at)\`. Prevent overlapping shows on one screen with a Postgres **exclusion constraint**: \`EXCLUDE USING gist (screen_id WITH =, tstzrange(starts_at, ends_at) WITH &&)\`
- \`show_seats(id, show_id, seat_id, price, status, held_until, hold_token, booking_id, version)\` with \`UNIQUE(show_id, seat_id)\`, created in bulk when a show is scheduled (\`INSERT ... SELECT\` from seats)
- \`bookings(id, user_id, show_id, status, total, created_at)\`, \`payments(id, booking_id, gateway_txn_id UNIQUE, status)\`

**Indexes:** \`show_seats(show_id, status)\` for availability, a partial index \`WHERE status = 'HELD'\` on \`held_until\` for the sweeper, and \`shows(screen_id, starts_at)\`.

**Why per-show rows instead of computing availability from bookings:** you get a concrete row to lock or conditionally update. "Is F7 free?" becomes a primary-key lookup. Two bookings for the same seat are impossible because of the constraint.

**Scale:** a 300-seat screen × 5 shows × 1,000 screens is about 1.5M rows a day, which is easy for Postgres. Partition \`show_seats\` by show date and archive old partitions.`,
    codeSnippet: `create table show_seats (
  id          bigserial primary key,
  show_id     bigint not null references shows(id),
  seat_id     bigint not null references seats(id),
  price       numeric(10,2) not null,
  status      text not null default 'AVAILABLE' check (status in ('AVAILABLE','HELD','BOOKED')),
  held_until  timestamptz,
  hold_token  uuid,
  booking_id  bigint references bookings(id),
  version     bigint not null default 0,
  unique (show_id, seat_id)
);
create index idx_show_seats_avail on show_seats (show_id) where status = 'AVAILABLE';
create index idx_show_seats_expiry on show_seats (held_until) where status = 'HELD';`,
    followupTrap:
      "\"Why not store a seat bitmap per show in one row?\" It's compact, but every hold on any seat would lock or contend on that single row (a hot row), so concurrency is serialized for the whole show. Per-seat rows keep contention at seat level.",
  },
  {
    moduleId: 3,
    difficulty: "MEDIUM",
    category: "JPA & DB",
    question: "LAZY vs EAGER fetching: what causes LazyInitializationException and how do you avoid it properly?",
    elevatorPitch:
      "LAZY loads an association when you first access it, which needs an open persistence context. LazyInitializationException happens when you touch a lazy proxy after the transaction or session has closed, typically while serializing an entity to JSON in the controller. The proper fix is to load what each use case needs inside the service transaction (entity graph, fetch join or DTO projection) and return DTOs. Switching to EAGER or turning on open-in-view just hides the problem.",
    deepExplanation: `- **Defaults:** to-one is EAGER and to-many is LAZY. Make everything LAZY and fetch per use case.
- **Typical failure:** \`@Transactional\` service returns a \`Show\` → the controller serializes it → \`show.getMovie().getTitle()\` → the session is closed → exception.
- **Bad fixes:** EAGER everywhere (overfetching, cartesian products), \`spring.jpa.open-in-view=true\` (a connection held through rendering, hidden N+1), or \`Hibernate.initialize\` scattered around.
- **Good fixes:** return DTOs built inside the transaction, and use fetch plans per query (\`@EntityGraph\`, \`JOIN FETCH\`).
- **Bonus:** never expose entities in the API. You'd leak your schema, risk infinite recursion through bidirectional links, and allow over-posting.`,
    codeSnippet: `@Transactional(readOnly = true)
public ShowDetailsDto details(long showId) {
    Show show = showRepo.findWithMovieAndScreenById(showId)       // @EntityGraph method
            .orElseThrow(() -> new ShowNotFoundException(showId));
    return ShowDetailsDto.from(show);                              // mapped while session is open
}`,
    followupTrap:
      "\"What does `readOnly = true` actually do?\" Hibernate sets the session to read-only and skips dirty checking and snapshots, and Spring may route the query to a replica with a routing DataSource. It does *not* stop a native UPDATE from running.",
  },
  {
    moduleId: 3,
    difficulty: "MEDIUM",
    category: "JPA & DB",
    question: "How do you paginate and sort show listings efficiently? When does OFFSET pagination break down?",
    elevatorPitch:
      "For normal listings, Pageable with Page or Slice: LIMIT/OFFSET plus ORDER BY on an indexed column. Slice skips the count(*) query, which suits infinite scroll. OFFSET gets slower the deeper you go, because the database still reads and discards all the skipped rows, and rows shift between pages when new shows are added. For deep or live feeds I use keyset pagination: WHERE (starts_at, id) > (:lastStartsAt, :lastId) ORDER BY starts_at, id LIMIT 20.",
    deepExplanation: `- \`Page<T>\` = content + total count (an extra \`count(*)\`, which can be expensive). \`Slice<T>\` = content + \`hasNext\` (fetches size+1).
- **Sorting:** whitelist sortable fields. Client-supplied sort properties map straight to JPQL, so validate them. Always add a unique tiebreaker (\`id\`) for stable ordering.
- **OFFSET cost:** \`OFFSET 100000\` scans 100,020 rows. Keyset uses the index directly, so every page costs the same.
- **Spring Data keyset:** \`ScrollPosition.keyset()\` + \`Window<T>\` with \`findFirst20By...OrderByStartsAtAscIdAsc(ScrollPosition)\`.
- **Index:** a composite \`(city, starts_at, id)\` matching the filter and order.`,
    codeSnippet: `// Offset (fine for the first pages)
Page<Show> page = showRepo.findByCity("Mumbai", PageRequest.of(0, 20, Sort.by("startsAt", "id")));

// Keyset with Spring Data
Window<Show> first = showRepo.findFirst20ByCityOrderByStartsAtAscIdAsc("Mumbai", ScrollPosition.keyset());
Window<Show> next  = showRepo.findFirst20ByCityOrderByStartsAtAscIdAsc("Mumbai", first.positionAt(first.size() - 1));`,
    followupTrap:
      "\"How do you show 'page 7 of 120' with keyset pagination?\" You can't jump straight to page 7 cheaply. Keyset gives you next and previous. If the product needs numbered pages, use offset for shallow pages, or an approximate count from `pg_class.reltuples`.",
  },
  {
    moduleId: 3,
    difficulty: "HARD",
    category: "JPA & DB",
    question: "How should equals() and hashCode() be implemented for JPA entities like Booking?",
    elevatorPitch:
      "Don't use Lombok @Data or every field, and don't use a generated id naively. The id is null before persist, so the hash changes after save and the entity gets lost in a HashSet. The safe options are a natural or business key (such as a booking reference generated in the constructor), or id-based equals with a constant hashCode, the Vlad Mihalcea pattern. Also compare using Hibernate's effective class so proxies work.",
    deepExplanation: `**Requirements:** equality must stay the same across all entity states (transient, managed, detached, removed) and work with Hibernate proxies (subclasses).

**Bad:** all fields (lazy fields trigger loading, mutable fields change the hash). \`@Data\` on entities (plus toString recursion through bidirectional links). Using \`id\` in hashCode when the id is generated at insert time.

**Good options:**
1. **Business key:** a \`bookingRef\` UUID or ULID assigned at construction, immutable and unique. Use it for equals and hashCode.
2. **Id + constant hashCode:** \`equals\` compares non-null ids, and \`hashCode\` returns \`getClass().hashCode()\`. Buckets degrade, but entity sets are small.
3. **App-assigned UUIDv7 id:** the id exists before persist and stays sortable for index locality.

**Proxies:** use \`Hibernate.getClass(o)\` or \`instanceof\` rather than \`getClass() ==\`, and access fields through getters.`,
    codeSnippet: `@Entity
public class Booking {
    @Id @GeneratedValue private Long id;

    @Column(nullable = false, unique = true, updatable = false)
    private UUID bookingRef = UUID.randomUUID();        // business key exists before persist

    @Override public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof Booking other)) return false; // works with Hibernate proxies
        return bookingRef.equals(other.getBookingRef());
    }
    @Override public int hashCode() { return bookingRef.hashCode(); }
    public UUID getBookingRef() { return bookingRef; }
}`,
    followupTrap:
      "\"Why not just leave equals/hashCode as Object's identity?\" Within one persistence context Hibernate guarantees one instance per row, so identity works. Across contexts (detached plus reloaded), or in Sets that outlive the session, two objects for the same row won't be equal.",
  },

  // ─────────────────────── Concurrency & Locking ───────────────────────
  {
    moduleId: 4,
    difficulty: "HARD",
    category: "Concurrency & Locking",
    question:
      "How do you prevent double-booking of the last seat during a blockbuster movie release?",
    elevatorPitch:
      "Defence in depth, with Postgres as the source of truth. Holding a seat is an atomic conditional update: UPDATE show_seats SET status='HELD' WHERE id=? AND status='AVAILABLE'. If 0 rows change, someone else got it and we return 409. Redis SET NX PX in front absorbs most of the contention cheaply with a 10-minute TTL. Payment happens outside any lock. Confirmation is another conditional update keyed by the hold token, and a UNIQUE(show_id, seat_id) constraint on booking_seats guarantees a double sale can't be committed even if every other layer has a bug.",
    deepExplanation: `**Flow:**
1. **Hold (milliseconds):** Redis \`SET hold:{show}:{seat} {token} NX PX 600000\`. If it fails, return 409 immediately without touching the DB. Then \`UPDATE ... WHERE status='AVAILABLE'\` for all requested seats in one statement, checking that the row count equals the number of seats. If it doesn't match, roll back and release the Redis keys.
2. **Pay (minutes, no locks held):** redirect to the gateway with the booking id.
3. **Confirm (webhook, idempotent):** \`UPDATE show_seats SET status='BOOKED', booking_id=? WHERE id IN (...) AND status='HELD' AND hold_token=?\` → insert booking rows (unique constraint) → publish an event after commit.
4. **Expire:** a sweeper releases \`HELD\` rows past \`held_until\` with \`FOR UPDATE SKIP LOCKED\`. If a payment succeeds after the hold expired and the seat was resold, refund automatically.

**Why each layer:** Redis keeps the 50k-users-per-minute spike away from the DB. The conditional update is the real mutual exclusion. The constraint is the last line of defence. Locking multiple seats in sorted order prevents deadlocks.

**Choosing a locking style:** a conditional UPDATE is effectively optimistic concurrency without a version round-trip, and it's the cheapest. Use \`SELECT ... FOR UPDATE\` when you need to read and decide on several columns. Use \`@Version\` for entity edits done through a form.

**At blockbuster scale:** add a virtual waiting room or queue at the edge, per-user rate limits, and seat-map reads from cache with very short TTLs.`,
    codeSnippet: `@Transactional
public SeatHold hold(long showId, List<Long> seatIds, String userId) {
    String token = UUID.randomUUID().toString();
    List<Long> sorted = seatIds.stream().sorted().toList();          // deterministic order

    if (!redisHolds.tryAcquireAll(showId, sorted, token, Duration.ofMinutes(10))) {
        throw new SeatAlreadyBookedException(sorted);               // fast path, no DB hit
    }
    int updated = jdbc.sql("""
            update show_seats set status = 'HELD', hold_token = :token,
                   held_until = now() + interval '10 minutes'
            where show_id = :showId and id in (:ids) and status = 'AVAILABLE'
            """).param("token", UUID.fromString(token)).param("showId", showId).param("ids", sorted).update();

    if (updated != sorted.size()) {
        redisHolds.releaseAll(showId, sorted, token);               // compare-and-delete (Lua)
        throw new SeatAlreadyBookedException(sorted);               // rollback partial update
    }
    return new SeatHold(token, showId, sorted);
}`,
    followupTrap:
      "\"Redis fails over and the new primary lost the hold key. Can two users now book F7?\" Both can get past Redis, but only one conditional UPDATE matches status='AVAILABLE'. The second gets 0 rows and a 409. That's why Redis must never be the only guard.",
  },
  {
    moduleId: 4,
    difficulty: "HARD",
    category: "Concurrency & Locking",
    question:
      "Explain @Transactional propagation and rollback rules when payment fails after seat reservation.",
    elevatorPitch:
      "Don't run the gateway call inside the seat transaction. Use separate, short transactions: reserve (commit), charge (no transaction), then confirm or release (commit). Inside a transaction, REQUIRED joins the outer one, so an inner failure marks everything rollback-only. REQUIRES_NEW suspends it and commits independently, which suits audit logs of failed attempts. By default only unchecked exceptions roll back, so a checked PaymentDeclinedException commits unless you add rollbackFor.",
    deepExplanation: `**Propagation cheat sheet:**
- \`REQUIRED\` (default): join the existing transaction or start one. A RuntimeException in an inner REQUIRED method marks the *shared* transaction rollback-only. If the outer method catches it and carries on, commit fails with \`UnexpectedRollbackException\`.
- \`REQUIRES_NEW\`: suspend the outer transaction and run an independent one that commits or rolls back on its own. It uses a **second DB connection**, so watch pool exhaustion under load.
- \`NESTED\`: a savepoint inside the same transaction (JDBC only), so you can roll back part of it.
- \`MANDATORY\`, \`SUPPORTS\`, \`NOT_SUPPORTED\`, \`NEVER\`: assert or suspend.

**Rollback rules:** RuntimeException and Error roll back. Checked exceptions commit (inherited from EJB). Override with \`rollbackFor = PaymentDeclinedException.class\`, or \`noRollbackFor\`.

**Recommended checkout design:**
\`\`\`
tx1: hold seats (HELD, held_until)           → commit
     charge via gateway (no tx, no locks)     ← may take seconds or time out
tx2a: success → BOOKED + booking + outbox    → commit
tx2b: failure → release seats (AVAILABLE)    → commit  + audit row (REQUIRES_NEW)
\`\`\`
Holding a DB transaction, and its row locks, open during a 3-second gateway call kills throughput and risks connection-pool exhaustion. Gateway timeouts are ambiguous ("did it charge?"), so leave the seats HELD and let the webhook or a reconciliation job settle it.`,
    codeSnippet: `@Service
class CheckoutService {
    public BookingResponse checkout(CheckoutCmd cmd) {
        SeatHold hold = seatTx.hold(cmd);                       // @Transactional, commits
        try {
            PaymentResult r = gateway.charge(hold.amount(), cmd.idempotencyKey());   // no tx
            return seatTx.confirm(hold, r);                     // @Transactional
        } catch (PaymentDeclinedException e) {                  // checked
            seatTx.release(hold);                               // @Transactional
            audit.recordFailure(hold, e);                       // @Transactional(propagation = REQUIRES_NEW)
            throw new PaymentFailedException(e);                // unchecked → 402 via advice
        }
    }
}`,
    followupTrap:
      "\"The outer method catches the inner REQUIRED method's RuntimeException and returns normally. What happens?\" The commit throws UnexpectedRollbackException, because the inner proxy already marked the shared transaction rollback-only. Use REQUIRES_NEW or NESTED if a partial failure should be survivable.",
  },
  {
    moduleId: 4,
    difficulty: "MEDIUM",
    category: "Concurrency & Locking",
    question:
      "Compare optimistic vs pessimistic locking in JPA. Which fits seat booking better, and why?",
    elevatorPitch:
      "Optimistic locking (@Version) assumes conflicts are rare. It holds no locks and detects a conflict at write time with WHERE version = ?, failing with OptimisticLockException. Pessimistic locking (PESSIMISTIC_WRITE, which is SELECT … FOR UPDATE) assumes conflicts are likely and blocks other writers until commit. For a hot seat at a blockbuster launch, contention is high, so short pessimistic locks or an atomic conditional UPDATE give predictable results. For an ordinary show, or an admin editing show details, optimistic locking is cheaper and avoids waiting.",
    deepExplanation: `| | Optimistic (@Version) | Pessimistic (FOR UPDATE) |
|---|---|---|
| Lock held | none | row lock until commit |
| Conflict found | at flush/commit | before reading (others wait) |
| Under high contention | many failures and retries | queueing, but ordered success |
| Risks | retry storms, wasted work | deadlocks, lock waits, pool exhaustion |
| Long user think-time | ✅ (no locks held) | ❌ never hold locks across user interaction |

**For seats:** the read-decide-write window is milliseconds, and contention on popular seats is high. Options:
- **Conditional UPDATE** (\`WHERE status='AVAILABLE'\`): a single statement, the row lock lasts only as long as the statement, with no retries and no version round-trip. My default.
- **PESSIMISTIC_WRITE** when you must load the entity and apply several rules. Lock in sorted order and set \`lock.timeout\` or use \`NOWAIT\`.
- **@Version** still belongs on \`ShowSeat\` as a guard against lost updates from any other code path, such as admin price changes.

**Optimistic retries:** only retry idempotent operations, with a bounded count, backoff and a *fresh transaction* each time (spring-retry \`@Retryable\` on a different bean).`,
    codeSnippet: `// Pessimistic
@Lock(LockModeType.PESSIMISTIC_WRITE)
@QueryHints(@QueryHint(name = "jakarta.persistence.lock.timeout", value = "2000"))
@Query("select s from ShowSeat s where s.id in :ids order by s.id")
List<ShowSeat> lockForUpdate(Collection<Long> ids);

// Optimistic
@Entity class ShowSeat { @Version private long version; /* ... */ }
// → UPDATE show_seats SET status=?, version=4 WHERE id=? AND version=3`,
    followupTrap:
      "\"Does PESSIMISTIC_WRITE work the same on every database?\" No. Postgres emits FOR UPDATE, but support for lock timeouts and NOWAIT/SKIP LOCKED varies, and MySQL with REPEATABLE READ adds gap locks. Test against the real database with Testcontainers.",
  },
  {
    moduleId: 4,
    difficulty: "HARD",
    category: "Concurrency & Locking",
    question:
      "Which transaction isolation level would you use for booking? Would SERIALIZABLE alone solve double booking?",
    elevatorPitch:
      "Keep Postgres's default READ COMMITTED and make the critical writes race-free on their own terms with conditional updates, row locks and a unique constraint. SERIALIZABLE (SSI in Postgres) would also prevent double booking, because it aborts one of the conflicting transactions. But you must retry serialization failures (SQLSTATE 40001), and under launch-day contention the abort rate and retries hurt throughput. So it's correct, but expensive and easy to get wrong without retry logic.",
    deepExplanation: `**Anomalies by level (Postgres):**
- READ COMMITTED: no dirty reads. Non-repeatable reads, phantoms, lost updates and write skew are all possible.
- REPEATABLE READ (snapshot isolation): a stable snapshot. Concurrent updates to the same row fail with 40001. **Write skew is still possible** (two transactions read the same rows and update *different* rows).
- SERIALIZABLE (SSI): detects read/write dependency cycles, including write skew. Losers fail with 40001.

**Write skew in booking:** "max 10 seats per user per show". Two parallel requests each count 8, and each inserts 2 different seats, giving 12. Under READ COMMITTED that needs a lock on a parent row (the user-show row, \`FOR UPDATE\`), a constraint or trigger, or SERIALIZABLE.

**Practical choice:** READ COMMITTED + atomic statements + constraints. Use SERIALIZABLE for rare, complex invariants, wrapped in a retry with backoff (\`@Retryable(retryFor = CannotSerializeTransactionException.class)\` on the caller, so each attempt is a fresh transaction).`,
    codeSnippet: `// Enforcing "max 10 seats per user per show" without SERIALIZABLE
@Transactional
public void addSeats(long userId, long showId, List<Long> seatIds) {
    jdbc.sql("select 1 from user_show_quota where user_id = ? and show_id = ? for update")
        .params(userId, showId).query().singleRow();                // serialize per user+show
    int current = countSeats(userId, showId);
    if (current + seatIds.size() > 10) throw new SeatLimitExceededException();
    holdSeats(showId, seatIds, userId);
}`,
    followupTrap:
      "\"What's the default isolation in MySQL InnoDB, and does it matter here?\" REPEATABLE READ, with next-key and gap locks, so locking reads behave differently and gap-lock deadlocks are common. The same booking code can behave differently on MySQL and Postgres.",
  },
  {
    moduleId: 4,
    difficulty: "HARD",
    category: "Concurrency & Locking",
    question:
      "How would you implement a distributed lock or seat hold with Redis, and what are its failure modes?",
    elevatorPitch:
      "Acquire with a single atomic SET key token NX PX ttl, where the token is unique per hold. Release only if you still own it, using a Lua compare-and-delete. Pick a TTL longer than the work, or renew it. The failure modes: a GC pause or slow client can outlive the TTL, and failover can lose keys because replication is asynchronous. So Redis locks are an efficiency mechanism, not a correctness guarantee. Correctness comes from fencing tokens or, in our case, Postgres conditional updates and constraints.",
    deepExplanation: `**Acquire:** \`SET hold:42:F7 <uuid> NX PX 600000\`. NX means only if absent, PX sets the expiry, and doing both in one command means there's no crash window.

**Release:** \`if GET == token then DEL\` in a Lua script. A plain \`DEL\` could delete a *newer* hold that someone else acquired after yours expired.

**Failure modes:**
1. **Expiry during work:** the process pauses longer than the TTL, someone else acquires, and both act. Mitigations: a watchdog that renews the TTL (Redisson does this), and **fencing tokens**, where a monotonic number is checked by the resource on write.
2. **Failover:** the primary acknowledges SET, crashes before replicating, a replica is promoted without the key, and a second client acquires. Redlock tries to address this with a majority over N independent masters, but Kleppmann showed it still relies on timing assumptions.
3. **Clock jumps** affect TTL-based reasoning.

**For seat holds, Redis is the right tool for the job it actually does:** absorbing contention, plus TTL expiry that releases a 10-minute hold when users abandon checkout. The database's \`status\`/\`hold_token\` columns are the fencing mechanism.`,
    codeSnippet: `private static final RedisScript<Long> RELEASE = RedisScript.of("""
    if redis.call('GET', KEYS[1]) == ARGV[1] then
      return redis.call('DEL', KEYS[1])
    else
      return 0
    end
    """, Long.class);

boolean acquire(String key, String token, Duration ttl) {
    return Boolean.TRUE.equals(redis.opsForValue().setIfAbsent(key, token, ttl));   // SET NX PX
}
void release(String key, String token) {
    redis.execute(RELEASE, List.of(key), token);
}`,
    followupTrap:
      "\"Why not use Redis keyspace expiry notifications to release seats in the DB when a hold expires?\" They're pub/sub, fire-and-forget. If no subscriber is connected, or the instance restarts, the event is lost, and they fire when Redis gets round to evicting the key, not exactly at the TTL. Use a DB sweeper with held_until.",
  },
  {
    moduleId: 4,
    difficulty: "HARD",
    category: "Concurrency & Locking",
    question:
      "Two users select overlapping seats (A: F7, F8; B: F8, F7) and both use pessimistic locks. What can go wrong, and how do you prevent it?",
    elevatorPitch:
      "Deadlock. A locks F7 and waits for F8, while B locks F8 and waits for F7. Postgres detects the cycle after deadlock_timeout (1s by default) and aborts one with SQLSTATE 40P01. Prevent it by always acquiring locks in a deterministic order (ORDER BY seat id), or by locking all seats in one statement with an ORDER BY. Add lock timeouts or NOWAIT, keep transactions short, and treat any remaining deadlock as a retryable conflict.",
    deepExplanation: `**Why order matters:** if every transaction locks rows in ascending id order, a wait cycle can't form. Someone always holds the lowest id, and everyone else queues behind them.

**Techniques:**
- \`select ... where id in (:ids) order by id for update\`: a single statement with ordered locking.
- \`FOR UPDATE NOWAIT\` fails immediately if any row is locked. For seat selection, an instant "seat just taken" is often a better experience than waiting.
- \`FOR UPDATE SKIP LOCKED\` is great for work queues (the sweeper), **wrong** for "book exactly these seats".
- \`jakarta.persistence.lock.timeout\` hint and \`lock_timeout\` / \`statement_timeout\` in Postgres.
- Keep the transaction short: no HTTP calls while holding locks.

**Spring translation:** deadlocks show up as \`CannotAcquireLockException\` / \`PessimisticLockingFailureException\`. Map them to 409, or retry once.`,
    codeSnippet: `// One statement, deterministic order, fail fast if contended
@Query(value = """
    select * from show_seats
    where show_id = :showId and id in (:ids)
    order by id
    for update nowait
    """, nativeQuery = true)
List<ShowSeat> lockSeatsNoWait(long showId, Collection<Long> ids);`,
    followupTrap:
      "\"Is sorting in Java before running separate SELECT FOR UPDATE statements enough?\" Only if *every* code path locks in the same order, including admin tools and the sweeper. A single ordered statement, or one locking helper used everywhere, is much safer.",
  },

  // ───────────────────────────── System Design ─────────────────────────────
  {
    moduleId: 6,
    difficulty: "HARD",
    category: "System Design",
    question: "How do you handle idempotency in payment gateway webhooks?",
    elevatorPitch:
      "Webhooks are delivered at least once, so the handler must be safe to repeat. Verify the HMAC signature first. Then, in one transaction, insert the gateway's event_id into processed_webhooks (which has a unique constraint) and apply the state change as a conditional transition (PENDING to CONFIRMED only). The insert uses ON CONFLICT DO NOTHING, so a duplicate inserts 0 rows and we return 200 without doing anything. Ack fast and push side effects to after-commit events. On the outbound side, send an idempotency key with every charge request so client retries never charge twice.",
    deepExplanation: `**Why duplicates happen:** the gateway retries on timeouts or non-2xx responses, network blips duplicate deliveries, and the gateway may send both \`payment.authorized\` and \`payment.captured\`. Events can also arrive **out of order**.

**Handler recipe:**
1. Read the raw body → verify the signature (constant-time compare) → reject if the timestamp is too old (replay protection).
2. \`INSERT INTO processed_webhooks(event_id) ... ON CONFLICT DO NOTHING\` → 0 rows inserted means duplicate, return 200. (Catching the unique violation instead leaves the PostgreSQL transaction aborted.)
3. **Conditional transition:** \`UPDATE bookings SET status='CONFIRMED' WHERE id=? AND status IN ('PENDING')\`. A late "failed" event can't overwrite CONFIRMED, so the state machine guards ordering.
4. Insert an outbox event in the same transaction → commit → return 200 within the gateway's timeout.
5. Async: email, QR, analytics.

**Edge cases:**
- *Paid after the hold expired and the seat was resold:* mark it \`NEEDS_REFUND\` and refund automatically.
- *No webhook arrives:* a reconciliation job polls the gateway for PENDING bookings older than N minutes.
- *Outbound:* \`Idempotency-Key: booking-{id}-attempt-{n}\` on charge calls, because a retried POST returns the original result.`,
    codeSnippet: `@PostMapping("/api/payments/webhook")
ResponseEntity<Void> webhook(@RequestBody byte[] raw, @RequestHeader("X-Signature") String sig) {
    if (!signatureVerifier.isValid(raw, sig)) return ResponseEntity.status(401).build();
    PaymentWebhook hook = json.readValue(raw, PaymentWebhook.class);
    webhookService.handle(hook);             // idempotent, transactional
    return ResponseEntity.ok().build();      // ack fast; side effects run after commit
}

// inside handle(): duplicate-safe + order-safe
int changed = jdbc.sql("""
    update bookings set status = 'CONFIRMED', gateway_txn_id = :txn
    where id = :id and status = 'PENDING'
    """).param("txn", hook.txnId()).param("id", hook.bookingId()).update();
if (changed == 0) log.info("Booking {} already settled; ignoring {}", hook.bookingId(), hook.eventId());`,
    followupTrap:
      "\"Why not just check `if (booking.status == CONFIRMED) return;` instead of a dedupe table?\" That's check-then-act. Two concurrent deliveries both read PENDING and both send emails or create tickets. Only an atomic database guard (a unique insert or conditional update) resolves the race across instances.",
  },
  {
    moduleId: 6,
    difficulty: "MEDIUM",
    category: "System Design",
    question: "Design the 10-minute seat-hold expiry. How do abandoned holds get released reliably?",
    elevatorPitch:
      "Expiry is stored as data: show_seats.held_until. A sweeper runs every 15 seconds and releases expired holds in batches with UPDATE … WHERE id IN (SELECT … FOR UPDATE SKIP LOCKED LIMIT 500), so several instances can run it safely. Reads also treat HELD with held_until < now() as available, so users never wait for the sweeper. Redis TTL keys expire by themselves as the fast-path lock. Nothing relies on keyspace notifications.",
    deepExplanation: `**Layers:**
1. **Redis key TTL:** the fast-path lock disappears on its own after 10 minutes.
2. **DB truth:** \`status='HELD', held_until=now()+10m\`.
3. **Lazy expiry at read and hold time:** \`WHERE status='AVAILABLE' OR (status='HELD' AND held_until < now())\`. Correct even if the sweeper is behind.
4. **Sweeper:** batch release with SKIP LOCKED, plus an emitted event (\`SeatsReleased\`) so the live seat map can update over WebSocket or SSE.

**Partial index:** \`CREATE INDEX ... ON show_seats(held_until) WHERE status='HELD'\` keeps the sweeper query cheap.

**Payment races:** the user pays at 9:59 and the webhook arrives at 10:03, after the seats were released and possibly resold. The confirm step is conditional on \`hold_token\` and \`status='HELD'\`. If it fails, refund automatically and tell the user. Optionally extend the hold when the user lands on the payment page.

**Alternatives:** a delayed queue (RabbitMQ TTL with a dead-letter exchange, SQS delay) per hold works, but it's another moving part. A Redis sorted set keyed by expiry is fine too, but it still needs a poller.`,
    codeSnippet: `@Scheduled(fixedDelayString = "PT15S")
@Transactional
public void releaseExpired() {
    List<Long> released = jdbc.sql("""
        update show_seats set status = 'AVAILABLE', held_until = null, hold_token = null
        where id in (select id from show_seats
                     where status = 'HELD' and held_until < now()
                     order by held_until limit 500
                     for update skip locked)
        returning show_id
        """).query(Long.class).list();
    released.stream().distinct().forEach(showId -> events.publishEvent(new SeatsReleased(showId)));
}`,
    followupTrap:
      "\"What if the clocks on app servers differ?\" Compute `held_until` with the database's `now()`, never the app server clock, so every comparison uses one consistent clock.",
  },
  {
    moduleId: 6,
    difficulty: "HARD",
    category: "System Design",
    question:
      "After a booking commits you must publish BookingConfirmed to Kafka. How do you avoid losing or inventing events?",
    elevatorPitch:
      "That's the dual-write problem. Writing to Postgres and then Kafka can half-fail: the DB commits but the publish fails and the event is lost, or the publish succeeds but the DB rolls back and you get a phantom ticket email. The transactional outbox fixes it. Insert the event into an outbox table in the same transaction as the booking, then a relay (a poller with SKIP LOCKED, or Debezium CDC) publishes and marks it sent. Delivery becomes at-least-once, so consumers deduplicate by event id.",
    deepExplanation: `**Outbox table:** \`outbox(id uuid, aggregate_id, type, payload jsonb, created_at, published_at)\`.

**Relay options:**
- **Polling:** \`SELECT ... WHERE published_at IS NULL ORDER BY created_at LIMIT 100 FOR UPDATE SKIP LOCKED\` → send to Kafka → mark published. Simple, adds a little latency.
- **CDC (Debezium):** tails the Postgres WAL. Low latency, more infrastructure.

**Ordering:** use \`bookingId\` as the Kafka key so per-booking order is kept within its partition.

**Consumers:** idempotent (an inbox table of processed event ids, or upserts). Enable producer idempotence (\`enable.idempotence=true\`, the default in modern clients).

**Why not Kafka transactions or 2PC?** They can't span Postgres and Kafka atomically without XA, which is slow, fragile and poorly supported. The outbox gives you atomicity using the DB transaction you already have.

**For in-process side effects only** (an email from the same app), \`@TransactionalEventListener(AFTER_COMMIT)\` is enough, but the event is lost if the JVM crashes right after commit. Use the outbox when an event must not be lost.`,
    codeSnippet: `@Transactional
public BookingConfirmed confirm(long bookingId, String gatewayTxnId) {
    Booking b = bookings.confirm(bookingId, gatewayTxnId);         // conditional transition
    var event = new BookingConfirmed(b.ref(), b.showId(), b.userEmail(), b.seatLabels(), Instant.now());
    outbox.save(OutboxEvent.of("booking", b.ref(), "BookingConfirmed", json.writeValueAsString(event)));
    return event;                                                  // both rows commit or neither
}

@Scheduled(fixedDelay = 500)
@Transactional
void relay() {
    for (OutboxEvent e : outbox.lockUnpublished(100)) {            // FOR UPDATE SKIP LOCKED
        kafka.send("booking-events", e.aggregateId(), e.payload()).join();
        e.markPublished();
    }
}`,
    followupTrap:
      "\"The relay sends to Kafka, then crashes before marking the row published. What happens?\" It publishes again after restart, so you get a duplicate. That's why the outbox is at-least-once and every consumer must be idempotent.",
  },
  {
    moduleId: 6,
    difficulty: "MEDIUM",
    category: "System Design",
    question:
      "How do you send confirmation emails and QR tickets without slowing down or breaking checkout?",
    elevatorPitch:
      "Take them off the request path. The booking commits, then an AFTER_COMMIT event or outbox message triggers a consumer that generates the QR code and sends the email, with retries and backoff, and a dead-letter queue after N failures. Checkout only waits for the database write. If SMTP is down, bookings still succeed, and tickets go out when it recovers. The user can also download the ticket from 'My Bookings' at any time.",
    deepExplanation: `**Options by durability:**
- \`@Async\` + \`@TransactionalEventListener(AFTER_COMMIT)\`: simplest, in-process. Lost if the JVM dies. Fine for nice-to-have effects.
- **Outbox → Kafka/RabbitMQ → notification service:** durable, retryable, scales independently. Use a DLQ for poison messages.

**Reliability details:**
- Retry with exponential backoff and jitter (Spring Kafka \`@RetryableTopic\`, or RabbitMQ DLX with TTL).
- Idempotency: track \`email_sent_at\` per booking, or dedupe on event id, so a retry doesn't send two emails.
- The QR payload is a signed token (\`bookingRef\` + HMAC), so gate staff can verify offline and forged tickets fail.
- Generate the PDF or QR lazily and cache it in object storage, linked from the email.

**Backpressure:** with virtual threads, the async executor can create unlimited threads, but your SMTP provider has a rate limit. Bound concurrency with a semaphore or consumer concurrency settings.`,
    codeSnippet: `@RetryableTopic(attempts = "5", backoff = @Backoff(delay = 2000, multiplier = 2.0),
                dltTopicSuffix = ".dlt")
@KafkaListener(topics = "booking-events", groupId = "notifications")
void onBookingEvent(BookingConfirmed e) {
    if (!sentLog.markIfFirst(e.bookingId())) return;           // idempotent consumer
    byte[] qr = qrGenerator.signedTicket(e.bookingId(), e.showId(), e.seats());
    mailer.sendTicket(e.userEmail(), e.bookingId(), qr);
}`,
    followupTrap:
      "\"Where does the retry state live if the notification service restarts mid-backoff?\" With @RetryableTopic it lives in Kafka retry topics, so it survives restarts. With in-memory @Retryable it's lost. That's the reason to use the broker for retries.",
  },
  {
    moduleId: 7,
    difficulty: "HARD",
    category: "System Design",
    question:
      "Design the booking system for a blockbuster launch: 1M users hit 'Book' within minutes for 50k seats. What's your architecture?",
    elevatorPitch:
      "Protect the core with layers. A CDN serves the static app and cached show data. A virtual waiting room or token queue lets users in at the rate the system can handle. Per-user rate limits apply at the gateway. Seat maps are read from short-TTL caches or pushed over SSE. Holds go through Redis SET NX, then Postgres conditional updates partitioned by show. Payment is asynchronous with idempotent webhooks, and notifications go through an outbox and Kafka. The goal: never oversell, degrade gracefully, and keep the database for decisions, not for browsing.",
    deepExplanation: `**Traffic shaping:**
- **Waiting room:** assign queue tokens at the edge and admit N users per second into seat selection. This turns an unbounded spike into a controlled flow.
- **Rate limiting:** per user and IP (token bucket in Redis or at the API gateway), and caps on holds per user.

**Read path (99% of traffic):** movie and show catalog through CDN and Redis with event-driven eviction. Seat map: a Redis hash per show (\`HSET seatmap:{show} F7 HELD\`) updated on every change and pushed to clients via SSE/WebSocket, so nobody polls Postgres.

**Write path:**
- Redis \`SET NX\` holds absorb contention. The Postgres conditional update is the truth.
- **Sharding by show_id:** one show's seats never span shards, so every transaction stays on one database. A hot show touches only its own rows, and per-seat rows avoid a single hot row.
- Stateless app instances on virtual threads scale horizontally. The DB connection pool is the real limit, so use pooling (PgBouncer, Neon's pooled endpoint).

**Async:** payments by webhook, idempotent. Outbox → Kafka → notifications and analytics.

**Resilience:** circuit breakers and timeouts on the gateway (Resilience4j), bulkheads separating browse from book, feature flags to switch off non-essential features (recommendations) at peak, and load tests that replay launch traffic.

**Observability:** watch hold-conflict rate, p99 hold latency, queue admission rate and webhook lag.`,
    codeSnippet: `Edge/CDN ─► Waiting-room ─► API Gateway (auth, rate-limit)
                                   │
         ┌─────────────────────────┼──────────────────────────┐
         ▼                         ▼                          ▼
  Catalog service           Booking service             Payment webhooks
  (Redis cache, CDN)        (virtual threads)           (idempotent)
                              │        │                       │
                       Redis holds   Postgres (shard by show)  │
                       SET NX PX     conditional UPDATE + UNIQUE
                                       │ outbox
                                       ▼
                                Kafka "booking-events" ─► notifications, analytics, seat-map SSE`,
    followupTrap:
      "\"Your waiting room admits users fairly, but bots grab all the seats. What now?\" Bot mitigation at the edge (CAPTCHA or proof-of-work at queue entry), a per-account and per-payment-instrument seat cap, verified accounts for launch sales, and anomaly detection on hold patterns.",
  },
];

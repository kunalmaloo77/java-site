import { type SeedModule, yt } from "./types";

export const module2: SeedModule = {
  id: 2,
  slug: "spring-boot-rest",
  orderIndex: 2,
  title: "Spring Boot Foundations & REST APIs",
  summary:
    "Build the booking API in layers: controller, service, repository. Covers constructor injection, the bean lifecycle, @Valid request validation and RFC 9457 error responses for SeatAlreadyBookedException.",
  fileName: "booking/api/BookingController.java",
  lesson: {
    problem: `The mobile app needs one endpoint to turn a seat hold into a booking: \`POST /api/shows/{showId}/bookings\`. Three clients will use it: the Android app, the iOS app and a partner website.

**What the business needs**

- A valid request creates the booking and returns it.
- A bad request is rejected with a message the app can show next to the right field.
- "Someone else got that seat" is a normal outcome. The app should offer other seats and not show a crash screen.

**What makes it hard**

- Clients decide what to do from the **status code and error shape**, so both are part of the contract.
- The same booking rules will later be called from a payment webhook and a Kafka listener, not just from HTTP.
- The rules need fast tests that don't start a server or a database.`,
    naive: `The quickest version puts everything in the controller:

\`\`\`java
@RestController
public class BookingController {

    @Autowired private ShowSeatRepository seats;
    @Autowired private BookingRepository bookings;

    @PostMapping("/api/shows/{showId}/bookings")
    public ResponseEntity<?> create(@PathVariable long showId, @RequestBody Map<String, Object> body) {
        try {
            List<String> numbers = (List<String>) body.get("seatNumbers");
            for (String number : numbers) {
                ShowSeat seat = seats.findByShowIdAndNumber(showId, number);
                if (!seat.isAvailable()) throw new RuntimeException("Seat taken: " + number);
                seat.book();
                seats.save(seat);
            }
            return ResponseEntity.ok(bookings.save(new Booking(showId, numbers)));
        } catch (Exception e) {
            return ResponseEntity.status(500).body(e.getMessage());
        }
    }
}
\`\`\`

**Why it looks right:** it's one file, a request from Postman books the seat, and the \`catch\` means the client always gets some answer.`,
    failure: `Now the three clients start sending real traffic:

| Request | What the client gets | What it should get |
|---|---|---|
| \`{}\` with no seats | \`500\` caused by a \`NullPointerException\` | \`400\` naming the \`seatNumbers\` field |
| 200 seats in one request | \`200\`, and most of the hall is gone | \`400\`, at most 10 seats |
| Seat F7, already sold | \`500 Seat taken: F7\` | \`409 Conflict\` with the seat number |
| F6 is free, F7 is sold | \`500\`, but **F6 stays booked** | \`409\`, and nothing is booked |
| The database is down | \`500\` with the raw driver message | \`500\` with no internal details |

The third row does the most damage. To a client, \`500\` means "the server broke, try again", so the app retries a request that can never succeed. On a busy launch those retries become extra load.

The fourth row is a data bug. There is no transaction around the loop, so each \`save\` commits on its own.

**Root cause:** one method owns HTTP parsing, validation, business rules, transactions and error mapping. None of them can be reused or tested alone, and a single \`catch\` makes every failure look the same.`,
    improved: `The work is split so that each concern has one owner:

| Failure | Fix |
|---|---|
| Missing or oversized input | \`CreateBookingRequest\` record with constraints, switched on by \`@Valid\` |
| Conflict reported as 500 | \`SeatAlreadyBookedException\`, mapped to \`409\` in one place |
| Error text parsed by clients | \`ProblemDetail\` with a stable \`type\` and a \`seatNumbers\` property |
| Half-finished booking | \`BookingService\` owns a \`@Transactional\` method |
| Hard to test | Constructor injection, so a unit test can call \`new BookingService(...)\` |

Notice how little is left in the controller: it receives a valid request, calls **one** service method and returns \`201 Created\` with a \`Location\` header.`,
    tradeoffs: `| Decision | Choose it when | Choose something else when |
|---|---|---|
| **Controller, service, repository** | There are business rules, transactions or more than one caller | It's a tiny read-only lookup. A controller calling a repository can be enough |
| **Exceptions + \`@RestControllerAdvice\`** | Failures should stop the work and roll back | The failure is an expected result the caller must handle. Return a sealed result type (module 1) |
| **Bean Validation** | The rule is about one request's shape: size, pattern, required | The rule needs the database or other state. Put it in the service |
| **\`ProblemDetail\`** | You're designing a new API | Existing clients already depend on another error format |
| **Spring MVC** | Most endpoints. Virtual threads handle blocking calls well | You stream to very many clients with backpressure. Consider WebFlux |

### Costs to know about

- Separate request, domain and response types mean mapping code. You get the freedom to change the database without breaking clients.
- Central exception handling is convenient but far from the code that throws. Keep the exceptions few and specific.`,
    exercise: {
      brief: `**The task:** add \`POST /api/bookings/{bookingId}/cancellation\`. A customer can cancel until two hours before the show, and has to give a reason.

Assume \`BookingRepository\` and \`Booking\` exist. Any signed-in user can call this for now. Module 5 deals with whose booking it is.`,
      acceptanceCriteria: [
        `A valid cancellation returns \`204 No Content\`.`,
        `A blank reason, or one over 200 characters, returns \`400\`, and the service is never called.`,
        `An unknown booking id returns \`404\` as a \`ProblemDetail\`.`,
        `Less than two hours before the show returns \`409\` with a \`cancellableUntil\` property.`,
        `Cancelling the same booking twice returns \`204\` both times.`,
        `The service has no HTTP types in it, and its time rule can be tested without waiting for real time to pass.`,
      ],
      starterCode: `public record CancelBookingRequest(String reason) {}   // TODO: constraints

@RestController
@RequestMapping("/api/bookings/{bookingId}/cancellation")
class CancellationController {
    // TODO: constructor injection

    @PostMapping
    ResponseEntity<Void> cancel(@PathVariable String bookingId,
                                @RequestBody CancelBookingRequest request) {
        // TODO: one service call, then 204
        throw new UnsupportedOperationException();
    }
}

@Service
class CancellationService {
    static final Duration CUTOFF = Duration.ofHours(2);

    @Transactional
    public void cancel(String bookingId, String reason) {
        // TODO: load, check, change state
    }
}

// Available on Booking:
//   Instant showStartsAt();  boolean isCancelled();  void cancel(String reason);`,
      hints: [
        `Constraints on the record do nothing until the \`@RequestBody\` parameter also has \`@Valid\`. Spring already turns the validation failure into a \`400\`.`,
        `Inject a \`java.time.Clock\` into the service and call \`clock.instant()\`. A test can then pass \`Clock.fixed(...)\`.`,
        `Order matters for the last-but-one rule. Check \`isCancelled()\` **before** the time limit. Otherwise a repeated request that arrives after the cutoff gets a \`409\` for a booking that is already cancelled.`,
      ],
      solution: `\`\`\`java
public record CancelBookingRequest(@NotBlank @Size(max = 200) String reason) {}

@RestController
@RequestMapping("/api/bookings/{bookingId}/cancellation")
class CancellationController {
    private final CancellationService cancellations;
    CancellationController(CancellationService cancellations) { this.cancellations = cancellations; }

    @PostMapping
    ResponseEntity<Void> cancel(@PathVariable String bookingId,
                                @Valid @RequestBody CancelBookingRequest request) {
        cancellations.cancel(bookingId, request.reason());
        return ResponseEntity.noContent().build();
    }
}

@Service
class CancellationService {
    static final Duration CUTOFF = Duration.ofHours(2);
    private final BookingRepository bookings;
    private final Clock clock;                       // declare a Clock.systemUTC() bean

    CancellationService(BookingRepository bookings, Clock clock) {
        this.bookings = bookings;
        this.clock = clock;
    }

    @Transactional
    public void cancel(String bookingId, String reason) {
        Booking booking = bookings.findById(bookingId)
            .orElseThrow(() -> new BookingNotFoundException(bookingId));
        if (booking.isCancelled()) return;           // repeat request: already done

        Instant cancellableUntil = booking.showStartsAt().minus(CUTOFF);
        if (clock.instant().isAfter(cancellableUntil)) {
            throw new CancellationClosedException(cancellableUntil);
        }
        booking.cancel(reason);                      // dirty checking saves it on commit
    }
}

// In GlobalExceptionHandler
@ExceptionHandler(BookingNotFoundException.class)
ProblemDetail notFound(BookingNotFoundException ex) {
    return ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, "Booking not found");
}

@ExceptionHandler(CancellationClosedException.class)
ProblemDetail tooLate(CancellationClosedException ex) {
    ProblemDetail pd = ProblemDetail.forStatusAndDetail(
        HttpStatus.CONFLICT, "This booking can no longer be cancelled");
    pd.setProperty("cancellableUntil", ex.cancellableUntil());
    return pd;
}
\`\`\`

Both exceptions extend \`RuntimeException\`, so they roll the transaction back.

**Go further:** cancelling should also free the seats and start a refund. Which of those belongs in this transaction, and which can happen later? Module 6 answers that.`,
    },
  },
  conceptMarkdown: `Spring Boot 4 (on Spring Framework 7, Jakarta EE 11 and Jackson 3) is still the same idea underneath: an **IoC container** creates your objects (beans), wires their dependencies, and wraps them in proxies that add transactions, security and caching.

\`\`\`diagram
---
title: Request flow for POST /api/shows/{showId}/bookings
---
flowchart TD
  http([HTTP request]) --> ds[DispatcherServlet]
  ds --> ctrl["BookingController<br/>validates DTO, maps HTTP and domain"]
  ctrl --> svc["BookingService<br/>@Transactional business rules"]
  svc --> repo["SeatRepository<br/>Spring Data JPA"]
  svc --> pay["PaymentClient<br/>outbound HTTP"]
  repo --> db[(PostgreSQL)]
  err{{Exception anywhere}} -.-> advice["@RestControllerAdvice"]
  advice -.-> problem["ProblemDetail JSON<br/>RFC 9457"]
\`\`\`

## Layered architecture

- **Controller**: HTTP only. It parses and validates input, calls *one* service method and maps the result to a response DTO. No business logic and no repositories.
- **Service**: the use case ("hold seats", "confirm booking"). It owns transaction boundaries and domain rules.
- **Repository**: persistence. In this project these are Spring Data JPA interfaces (module 3).

Keeping the layers strict means you can unit-test \`BookingService\` with mocks, and swap a REST controller for a Kafka listener without touching business logic.

## Dependency injection

Spring creates the beans and passes them their dependencies. Prefer **constructor injection**: fields can be \`final\`, dependencies are visible in the signature, and tests can just call \`new BookingService(mockRepo, mockClient)\`. With a single constructor, \`@Autowired\` is optional.

When there are two implementations of an interface (\`RazorpayGateway\`, \`StripeGateway\`), choose one with \`@Primary\` or \`@Qualifier("razorpay")\`. Otherwise startup fails with \`NoUniqueBeanDefinitionException\`.

## Bean lifecycle & scopes

\`\`\`diagram
---
title: Singleton bean lifecycle
---
flowchart TD
  a["instantiate (constructor)"] --> b[inject dependencies]
  b --> c["*Aware callbacks"]
  c --> d[BeanPostProcessor.before]
  d --> e["@PostConstruct"]
  e --> f["BeanPostProcessor.after<br/>proxies created here"]
  f --> g[bean in use]
  g --> h[context shutdown]
  h --> i["@PreDestroy"]
\`\`\`

Beans are **singletons** by default, so keep them stateless and thread-safe. A \`prototype\` bean injected into a singleton is created **once**, at injection time. Use \`ObjectProvider<T>\` if you need a fresh instance per call. \`@PostConstruct\` is a good place to warm a cache. \`@PreDestroy\` is where you flush buffers.

## DTO validation with @Valid

Put Jakarta Bean Validation constraints on the request record and add \`@Valid\` on the \`@RequestBody\`. Without \`@Valid\`, the annotations are **never checked**. A failure raises \`MethodArgumentNotValidException\`, which Spring turns into a 400.

\`\`\`java
public record CreateBookingRequest(
    @NotEmpty @Size(max = 10) List<@Pattern(regexp = "[A-Z][0-9]{1,2}") String> seatNumbers,
    @NotBlank String holdToken) {}
\`\`\`

## Global exception handling

\`@RestControllerAdvice\` centralises error mapping. Return \`ProblemDetail\` (RFC 9457) so every error has the same shape: \`type\`, \`title\`, \`status\`, \`detail\`, plus custom properties such as \`seatNumbers\`. When several handlers match, Spring picks the **most specific exception type**, so a \`SeatAlreadyBookedException\` handler beats a generic \`RuntimeException\` handler.

## Configuration & profiles

Put settings such as \`booking.hold-duration=PT10M\` in a \`@ConfigurationProperties\` record. You get type safety, validation and IDE autocompletion. Use profiles (\`application-prod.yaml\`) for per-environment overrides, and keep secrets in environment variables, never in git.
`,
  javaCodeSnippet: `package com.cinebook.booking.api;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import java.net.URI;
import java.time.Duration;
import java.util.List;

// ---- api/CreateBookingRequest.java ------------------------------------
public record CreateBookingRequest(
        @NotEmpty @Size(max = 10)
        List<@Pattern(regexp = "[A-Z][0-9]{1,2}") String> seatNumbers,
        @NotBlank String holdToken) {}

// ---- api/BookingController.java ---------------------------------------
@RestController
@RequestMapping("/api/shows/{showId}/bookings")
public class BookingController {

    private final BookingService bookingService;      // constructor injection, final field

    public BookingController(BookingService bookingService) {
        this.bookingService = bookingService;
    }

    @PostMapping
    public ResponseEntity<BookingResponse> create(@PathVariable long showId,
                                                  @Valid @RequestBody CreateBookingRequest request) {
        BookingResponse booking = bookingService.confirmBooking(showId, request.seatNumbers(), request.holdToken());
        return ResponseEntity
                .created(URI.create("/api/bookings/" + booking.bookingId()))
                .body(booking);
    }
}

// ---- booking/SeatAlreadyBookedException.java --------------------------
public class SeatAlreadyBookedException extends RuntimeException {
    private final List<String> seatNumbers;

    public SeatAlreadyBookedException(List<String> seatNumbers) {
        super("Seats already booked: " + seatNumbers);
        this.seatNumbers = List.copyOf(seatNumbers);
    }
    public List<String> seatNumbers() { return seatNumbers; }
}

// ---- api/GlobalExceptionHandler.java ----------------------------------
@RestControllerAdvice
public class GlobalExceptionHandler {

    @ExceptionHandler(SeatAlreadyBookedException.class)
    public ProblemDetail seatTaken(SeatAlreadyBookedException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, ex.getMessage());
        pd.setTitle("Seat already booked");
        pd.setType(URI.create("https://cinebook.dev/problems/seat-already-booked"));
        pd.setProperty("seatNumbers", ex.seatNumbers());
        return pd;                                   // 409 + application/problem+json
    }

    @ExceptionHandler(HoldExpiredException.class)
    public ProblemDetail holdExpired(HoldExpiredException ex) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.GONE, "Your seat hold expired. Please select seats again.");
    }
}

// ---- config/BookingProperties.java ------------------------------------
@ConfigurationProperties(prefix = "booking")
@Validated
public record BookingProperties(
        @NotNull Duration holdDuration,            // booking.hold-duration=PT10M
        @Min(1) @Max(10) int maxSeatsPerBooking) {}
`,
  quiz: [
    {
      questionText:
        "A client POSTs `{ \"seatNumbers\": [], \"holdToken\": \"\" }` and gets a 201 with an empty booking, even though the record has @NotEmpty and @NotBlank. What's missing?",
      codeSnippet: `@PostMapping
public BookingResponse create(@PathVariable long showId,
                              @RequestBody CreateBookingRequest request) { ... }`,
      options: [
        "@Validated on the record class",
        "@Valid on the @RequestBody parameter",
        "A BindingResult parameter",
        "spring.validation.enabled=true in application.yaml",
      ],
      correctOptionIndex: 1,
      explanation:
        "Bean Validation only runs on a request body when the parameter is marked `@Valid` (or `@Validated`). The constraints on the record are just metadata until then. `@Validated` on the record does nothing. A BindingResult only collects errors once validation runs. There's no such property.",
    },
    {
      questionText:
        "You add `StripeGateway` next to the existing `RazorpayGateway`. Both implement `PaymentGateway` and both are @Component. BookingService takes `PaymentGateway gateway` in its constructor. What happens at startup?",
      options: [
        "Spring injects whichever bean was registered first",
        "Spring injects a composite that calls both",
        "Startup fails with NoUniqueBeanDefinitionException",
        "Spring injects null and logs a warning",
      ],
      correctOptionIndex: 2,
      explanation:
        "With two candidates for one injection point and nothing to break the tie (`@Primary`, `@Qualifier`, or a parameter name matching a bean name), Spring fails fast with NoUniqueBeanDefinitionException. It never chooses based on registration order. It only collects all beans if you ask for `List<PaymentGateway>`. It never injects null for a required dependency.",
    },
    {
      questionText:
        "Your advice has handlers for `RuntimeException` (returns 500) and `SeatAlreadyBookedException extends RuntimeException` (returns 409). The service throws SeatAlreadyBookedException. What does the client get?",
      options: [
        "500: the first handler declared in the class wins",
        "409: Spring picks the handler for the most specific exception type",
        "Both handlers run and the last response wins",
        "A startup error because the handlers are ambiguous",
      ],
      correctOptionIndex: 1,
      explanation:
        "`ExceptionHandlerMethodResolver` sorts matching handlers by how close the declared type is to the thrown exception in the class hierarchy, so the exact match wins. Declaration order doesn't matter, only one handler runs, and parent/child exception types aren't considered ambiguous.",
    },
    {
      questionText:
        "`SeatMapBuilder` is `@Scope(\"prototype\")` and holds per-request state. It's constructor-injected into the singleton `BookingService`. Under load, users see each other's seats. Why?",
      options: [
        "Prototype beans are cached per thread",
        "The prototype was created once, when the singleton was built, so all requests share it",
        "Prototype scope only works in @Configuration classes",
        "Spring creates a new BookingService per request but reuses the builder",
      ],
      correctOptionIndex: 1,
      explanation:
        "Injection happens once, when the singleton is built, so it holds a single prototype instance for its whole life. Inject `ObjectProvider<SeatMapBuilder>` and call `getObject()` per use (or use a request-scoped proxy). Better still, don't keep per-request state in beans. Prototype scope isn't per-thread, works with any stereotype, and BookingService is a singleton.",
    },
    {
      questionText:
        "BookingService has exactly one constructor and no @Autowired annotation anywhere. What does Spring do?",
      options: [
        "Fails, because @Autowired is required for constructor injection",
        "Uses the no-arg constructor and leaves the fields null",
        "Uses the single constructor and resolves its parameters as beans",
        "Only works if the class is also annotated @Configurable",
      ],
      correctOptionIndex: 2,
      explanation:
        "Since Spring 4.3, a class with one constructor uses it for injection automatically. You only need `@Autowired` to pick between several constructors. There's no hidden no-arg constructor, and `@Configurable` is an AspectJ feature for objects created with `new`.",
    },
  ],
  resources: [
    {
      title: "Spring Beans and Dependency Injection",
      url: "https://docs.spring.io/spring-boot/reference/using/spring-beans-and-dependency-injection.html",
      resourceType: "ARTICLE",
      sourceName: "Spring Boot Docs",
      durationLabel: "5 min read",
      topicFocus: "Constructor injection, component scanning",
    },
    {
      title: "Error Responses & ProblemDetail (RFC 9457)",
      url: "https://docs.spring.io/spring-framework/reference/web/webmvc/mvc-ann-rest-exceptions.html",
      resourceType: "ARTICLE",
      sourceName: "Spring Framework Docs",
      durationLabel: "10 min read",
      topicFocus: "@RestControllerAdvice, ProblemDetail",
    },
    {
      title: "Error Handling for REST with Spring",
      url: "https://www.baeldung.com/exception-handling-for-rest-with-spring",
      resourceType: "ARTICLE",
      sourceName: "Baeldung",
      durationLabel: "12 min read",
      topicFocus: "Exception handling strategies compared",
    },
    {
      title: "Spring Boot full course: REST APIs (search)",
      url: yt("Amigoscode Spring Boot full course"),
      resourceType: "YOUTUBE",
      sourceName: "Amigoscode",
      durationLabel: "~2 hr",
      topicFocus: "Layered architecture end to end",
    },
    {
      title: "Spring Boot REST API validation & exception handling (search)",
      url: yt("Dan Vega Spring Boot validation exception handling"),
      resourceType: "YOUTUBE",
      sourceName: "Dan Vega",
      durationLabel: "~25 min",
      topicFocus: "@Valid, ProblemDetail",
    },
  ],
};

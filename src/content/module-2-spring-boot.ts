import { type SeedModule, yt } from "./types";

export const module2: SeedModule = {
  id: 2,
  slug: "spring-boot-rest",
  orderIndex: 2,
  title: "Spring Boot Foundations & REST APIs",
  summary:
    "Build the booking API in layers: controller, service, repository. Covers constructor injection, the bean lifecycle, @Valid request validation and RFC 9457 error responses for SeatAlreadyBookedException.",
  fileName: "booking/api/BookingController.java",
  conceptMarkdown: `Spring Boot 4 (on Spring Framework 7, Jakarta EE 11 and Jackson 3) is still the same idea underneath: an **IoC container** creates your objects (beans), wires their dependencies, and wraps them in proxies that add transactions, security and caching.

\`\`\`diagram
Request flow for POST /api/shows/{showId}/bookings

  HTTP ─► DispatcherServlet ─► BookingController      (validates DTO, maps HTTP <-> domain)
                                     │
                                     ▼
                               BookingService          (@Transactional business rules)
                                     │
                         ┌───────────┴───────────┐
                         ▼                       ▼
                 SeatRepository          PaymentClient
                 (Spring Data JPA)       (outbound HTTP)
                         │
                         ▼
                     PostgreSQL

  Exceptions anywhere ─► @RestControllerAdvice ─► ProblemDetail JSON (RFC 9457)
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
Singleton bean lifecycle

  instantiate (constructor) ─► inject dependencies ─► *Aware callbacks
        ─► BeanPostProcessor.before ─► @PostConstruct ─► BeanPostProcessor.after (proxies created here)
        ─► bean in use ... ─► context shutdown ─► @PreDestroy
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

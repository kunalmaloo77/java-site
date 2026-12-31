import { type SeedModule, yt } from "./types";

export const module5: SeedModule = {
  id: 5,
  slug: "security-rbac",
  orderIndex: 5,
  title: "Security & Role-Based Access Control",
  summary:
    "Secure the API with stateless JWT authentication and BCrypt password hashing. RBAC separates ROLE_USER (browse, hold and book seats) from ROLE_THEATER_ADMIN (add movies, schedule shows), with ownership checks on top.",
  fileName: "booking/security/SecurityConfig.java",
  lesson: {
    problem: `CineBook now has two kinds of users. Customers book seats. Theater managers add movies, schedule shows and see revenue, and they work for **competing companies** on the same platform.

**What the business needs**

- Anyone can browse. Only signed-in users can book.
- A manager controls their own theaters and no others.
- A leaked database must not reveal anyone's password.
- The API runs on several servers, and any of them can handle any request.

**What makes it hard**

- "Is this person a manager?" and "Does this manager run **this** theater?" are different questions.
- Everything in a request can be edited by the person sending it: the path, the body and the ids.`,
    naive: `Sign users in, give them a role, and protect the admin URLs:

\`\`\`java
@Bean
SecurityFilterChain api(HttpSecurity http) throws Exception {
    return http
        .authorizeHttpRequests(auth -> auth
            .requestMatchers("/api/admin/**").hasRole("THEATER_ADMIN")
            .anyRequest().permitAll())
        .oauth2ResourceServer(o -> o.jwt(Customizer.withDefaults()))
        .build();
}

@RestController
@RequestMapping("/api/admin/shows")
class ShowAdminController {

    @PostMapping
    ShowDto schedule(@RequestBody ScheduleShowRequest req) {
        return scheduling.schedule(req.theaterId(), req);   // theaterId comes from the client
    }
}
\`\`\`

**Why it looks right:** the rule is easy to read, customers are kept out of \`/api/admin\`, and the admin page only lists the manager's own theaters, so nobody ever clicks the wrong one.`,
    failure: `Meera manages theater 7. Theater 9 belongs to a competitor. She opens the browser's developer tools and resends a request with one number changed:

\`\`\`text
POST /api/admin/shows
Authorization: Bearer <Meera's own valid token>
{ "theaterId": 9, "movieId": 12, "startsAt": "2026-06-05T21:00" }

200 OK
\`\`\`

| Check | Result |
|---|---|
| Is the token genuine? | Yes |
| Does she have \`THEATER_ADMIN\`? | Yes |
| Does she manage theater 9? | **Nobody asked** |

This is **broken object level authorization**, also called IDOR. It is number one on the OWASP API Security Top 10. The logs show an ordinary request from a valid user.

### Two more problems in the same setup

- **It's open by default.** \`anyRequest().permitAll()\` makes every new endpoint public until someone remembers to protect it.
- **The role mapping is missing.** By default, Spring reads the \`scope\` claim and creates \`SCOPE_...\` authorities. With a custom \`roles\` claim, \`hasRole\` never matches, so real managers get \`403\`. Under pressure, someone "fixes" that by loosening the rule.

**Root cause:** hiding a button is not access control. The server checked **who** the caller is and **what kind** of user they are, but not whether they may touch **this object**.`,
    improved: `Every request passes three separate checks:

| Question | Where it's answered |
|---|---|
| Is this token genuine and still valid? | The resource server filter: signature and expiry |
| May this kind of user call this URL? | \`authorizeHttpRequests\`, ending in \`anyRequest().authenticated()\` |
| May this user touch **this** theater? | \`@PreAuthorize\` with \`@theaterAccess.canManage(...)\` |

Other changes to look for in the project code:

- \`theaterId\` moved into the path, so the check and the action use the same value.
- The user's id comes from the token's \`sub\` claim, never from the request.
- \`JwtAuthenticationConverter\` maps \`roles\` to \`ROLE_...\` authorities.
- \`@EnableMethodSecurity\` is on. Without it, the ownership check is silently ignored.
- Passwords go through a delegating encoder that uses BCrypt.`,
    tradeoffs: `| Approach | Choose it when | Avoid it when |
|---|---|---|
| **Stateless JWT** | Several services or mobile clients verify requests on their own | You must be able to log someone out instantly |
| **Server-side session** | One web app in a browser. Simple, and easy to revoke | Many independent services would need the session store |
| **External provider** (Keycloak, Auth0) | You need social login, MFA or single sign-on | A small internal tool where another dependency costs more than it saves |
| **\`@PreAuthorize\` ownership check** | A clear yes or no about one object | Filtering lists. Put the owner in the query |
| **Owner in the query** | Lists, and any read where "not yours" should look like "not found" | The rule involves more than the owner |

### Costs to know about

- **A JWT can't be recalled.** If a manager is fired, their token works until it expires. Short lifetimes limit the damage, and a denylist closes the gap but brings back shared state.
- **BCrypt is slow on purpose**, so a flood of logins uses a lot of CPU. Rate-limit the login endpoint.
- **Ownership checks cost a query.** That's usually fine. If you cache them, remember to evict when access is removed.`,
    exercise: {
      brief: `**The task:** customers open a booking with \`GET /api/bookings/{bookingId}\`. Booking ids are easy to guess, and the endpoint returns any booking to any signed-in user, including the email address on it. Fix it.`,
      acceptanceCriteria: [
        `The owner gets \`200\` with their booking.`,
        `Another signed-in user gets \`404\`, exactly as if the booking didn't exist.`,
        `A request without a token gets \`401\`.`,
        `The user id comes from the token, never from the path, query string or body.`,
        `There are tests for all three cases, and the test for the second one fails against the starter code.`,
      ],
      starterCode: `@RestController
@RequestMapping("/api/bookings")
class BookingQueryController {
    private final BookingRepository bookings;
    BookingQueryController(BookingRepository bookings) { this.bookings = bookings; }

    @GetMapping("/{bookingId}")
    BookingDetails get(@PathVariable String bookingId) {
        return bookings.findById(bookingId)                // any user, any booking
            .map(BookingDetails::from)
            .orElseThrow(() -> new BookingNotFoundException(bookingId));
    }
}

public interface BookingRepository extends JpaRepository<Booking, String> {
    // TODO
}

// Booking has a userId field that holds the JWT "sub" of whoever booked.
// BookingNotFoundException is already mapped to 404.`,
      hints: [
        `Write the failing test first. With \`spring-security-test\`, \`.with(jwt().jwt(j -> j.subject("user-2")))\` signs a request in as any user you like.`,
        `A \`403\` tells an attacker that the booking exists. If the owner is part of the query, "not yours" and "doesn't exist" are the same empty result.`,
        `Spring can pass you the verified token: \`@AuthenticationPrincipal Jwt jwt\`. The user id is \`jwt.getSubject()\`.`,
      ],
      solution: `\`\`\`java
public interface BookingRepository extends JpaRepository<Booking, String> {
    Optional<Booking> findByIdAndUserId(String id, String userId);
}

@GetMapping("/{bookingId}")
BookingDetails get(@PathVariable String bookingId, @AuthenticationPrincipal Jwt jwt) {
    return bookings.findByIdAndUserId(bookingId, jwt.getSubject())
        .map(BookingDetails::from)
        .orElseThrow(() -> new BookingNotFoundException(bookingId));
}
\`\`\`

\`\`\`java
private static RequestPostProcessor user(String id) {
    return jwt().jwt(j -> j.subject(id)).authorities(new SimpleGrantedAuthority("ROLE_USER"));
}

@Test void ownerSeesBooking() throws Exception {
    mvc.perform(get("/api/bookings/b-1").with(user("user-1"))).andExpect(status().isOk());
}

@Test void otherUserGetsNotFound() throws Exception {
    mvc.perform(get("/api/bookings/b-1").with(user("user-2"))).andExpect(status().isNotFound());
}

@Test void anonymousIsRejected() throws Exception {
    mvc.perform(get("/api/bookings/b-1")).andExpect(status().isUnauthorized());
}
\`\`\`

These tests need a booking \`b-1\` owned by \`user-1\`, and the real \`SecurityConfig\` has to be loaded.

**Why it works:** the ownership rule is part of the query, so nobody can load the booking first and forget to check it.

**Go further:** random ids such as UUIDs make guessing impractical. Why is that a useful extra and still not a replacement for the check?`,
    },
  },
  conceptMarkdown: `Spring Security 7 (which ships with Spring Boot 4) is a **chain of servlet filters** in front of the DispatcherServlet. Each request goes through the filters. One of them authenticates the caller (here, by validating a JWT), and later ones authorize the request against URL rules and method annotations.

\`\`\`diagram
---
title: Stateless JWT flow
---
sequenceDiagram
  participant C as Client
  participant F as SecurityFilterChain
  participant M as AuthenticationManager
  participant API as Controller
  Note over C,M: Log in
  C->>M: POST /api/auth/login {email, password}
  M->>M: DaoAuthenticationProvider loads the user, BCrypt matches()
  M-->>C: 200 accessToken (15 min, signed) + refreshToken (7 days, stored server-side)
  Note over C,API: Call the API
  C->>F: GET /api/shows/42/seats with Bearer token
  F->>F: BearerTokenAuthenticationFilter verifies signature and exp
  F->>F: AuthorizationFilter applies URL rules (hasRole)
  F->>API: JwtAuthenticationToken
  API->>API: @PreAuthorize("@theaterAccess.canManage(#theaterId)")
  API-->>C: response
\`\`\`

## Stateless JWT authentication

With **stateless** auth the server keeps no HTTP session. Each request carries a signed token containing \`sub\` (user id), \`roles\` and \`exp\`. Any instance behind the load balancer can verify it with the signing key, so there's no sticky session and no session store.

The simplest secure setup uses Spring's built-in **OAuth2 Resource Server** support (\`oauth2ResourceServer(o -> o.jwt(...))\`) rather than a hand-written filter. It validates the signature, expiry and claims for you. Keep access tokens **short-lived** (5–15 minutes) and use refresh tokens, because a JWT can't be "logged out" before it expires unless you keep a denylist.

Because the token travels in the \`Authorization\` header, which browsers never attach automatically, a stateless bearer-token API isn't exposed to CSRF, so you can disable it. If you put the JWT in a **cookie**, CSRF protection is needed again.

## Password hashing with BCrypt

Never store passwords, or fast hashes of them (MD5, SHA-256). **BCrypt** is deliberately slow and salts each hash, so the same password gives a different hash every time. You verify with \`encoder.matches(raw, hash)\`, not by comparing two hashes. Use \`PasswordEncoderFactories.createDelegatingPasswordEncoder()\`: it stores the algorithm id (\`{bcrypt}$2a$10$...\`) so you can move to Argon2 later without breaking existing users.

## RBAC: ROLE_USER vs ROLE_THEATER_ADMIN

| Capability | ROLE_USER | ROLE_THEATER_ADMIN |
|---|---|---|
| Browse movies & shows | ✅ | ✅ |
| Hold / book seats | ✅ | ✅ |
| Add movies, schedule shows | ❌ | ✅ (own theaters only) |
| View theater revenue | ❌ | ✅ (own theaters only) |

\`hasRole("THEATER_ADMIN")\` checks for the authority \`ROLE_THEATER_ADMIN\`. It adds the \`ROLE_\` prefix for you, and passing a value that already starts with \`ROLE_\` throws. Use \`hasAuthority(...)\` for fine-grained permissions such as \`SCOPE_shows:write\`.

## Method security & ownership checks

URL rules handle coarse access ("only admins under \`/api/admin/**\`"). Roles alone **can't express ownership**, though: PVR's admin must not be able to schedule shows in INOX's screens. Turn on \`@EnableMethodSecurity\` and use \`@PreAuthorize\` with a bean that checks the theater belongs to the caller. Without that annotation enabled, \`@PreAuthorize\` is **silently ignored**.

## Security hygiene checklist

- Return the same \`401\` for "unknown email" and "wrong password", so attackers can't enumerate accounts.
- Rate-limit \`/api/auth/login\` and seat-hold endpoints (bucket4j, or at the gateway).
- Store the signing key in a secret manager. Rotate it with a \`kid\` header and publish a JWKS.
- Never log tokens. Validate \`iss\` and \`aud\`, not just the signature.
`,
  javaCodeSnippet: `package com.cinebook.booking.security;

import org.springframework.context.annotation.*;
import org.springframework.http.HttpMethod;
import org.springframework.security.authentication.*;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.security.oauth2.server.resource.authentication.*;
import org.springframework.security.web.SecurityFilterChain;

@Configuration
@EnableMethodSecurity                       // without this, @PreAuthorize is silently ignored
public class SecurityConfig {

    @Bean
    SecurityFilterChain api(HttpSecurity http, JwtAuthenticationConverter jwtConverter) throws Exception {
        return http
            .csrf(csrf -> csrf.disable())                         // bearer tokens, no cookies
            .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authorizeHttpRequests(auth -> auth
                .requestMatchers("/api/auth/**", "/actuator/health/**").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/movies/**", "/api/shows/**").permitAll()
                .requestMatchers("/api/admin/**").hasRole("THEATER_ADMIN")
                .requestMatchers("/api/shows/*/holds/**", "/api/bookings/**").hasAnyRole("USER", "THEATER_ADMIN")
                .anyRequest().authenticated())                    // must come LAST
            .oauth2ResourceServer(o -> o.jwt(jwt -> jwt.jwtAuthenticationConverter(jwtConverter)))
            .build();
    }

    /** Map the "roles" claim ["USER"] to authorities ["ROLE_USER"]. */
    @Bean
    JwtAuthenticationConverter jwtAuthenticationConverter() {
        var authorities = new JwtGrantedAuthoritiesConverter();
        authorities.setAuthoritiesClaimName("roles");
        authorities.setAuthorityPrefix("ROLE_");
        var converter = new JwtAuthenticationConverter();
        converter.setJwtGrantedAuthoritiesConverter(authorities);
        return converter;
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        // {bcrypt}$2a$10$... : algorithm-tagged, so you can migrate to argon2 later
        return PasswordEncoderFactories.createDelegatingPasswordEncoder();
    }

    @Bean
    AuthenticationManager authenticationManager(UserDetailsService users, PasswordEncoder encoder) {
        var provider = new DaoAuthenticationProvider(users);
        provider.setPasswordEncoder(encoder);
        return new ProviderManager(provider);
    }
}

// ---- admin/ShowAdminController.java -----------------------------------
@RestController
@RequestMapping("/api/admin/theaters/{theaterId}/shows")
class ShowAdminController {

    private final ShowSchedulingService scheduling;
    ShowAdminController(ShowSchedulingService scheduling) { this.scheduling = scheduling; }

    @PostMapping
    @PreAuthorize("hasRole('THEATER_ADMIN') and @theaterAccess.canManage(#theaterId, authentication)")
    ShowDto schedule(@PathVariable long theaterId, @Valid @RequestBody ScheduleShowRequest req) {
        return scheduling.schedule(theaterId, req);
    }
}

// ---- security/TheaterAccess.java (ownership check) --------------------
@Component("theaterAccess")
class TheaterAccess {
    private final TheaterRepository theaters;
    TheaterAccess(TheaterRepository theaters) { this.theaters = theaters; }

    public boolean canManage(long theaterId, Authentication auth) {
        return theaters.existsByIdAndAdminUserId(theaterId, auth.getName());   // JWT "sub"
    }
}

// ---- auth/TokenService.java (issuing tokens) --------------------------
@Service
class TokenService {
    private final JwtEncoder encoder;
    TokenService(JwtEncoder encoder) { this.encoder = encoder; }

    String issueAccessToken(AppUser user) {
        Instant now = Instant.now();
        JwtClaimsSet claims = JwtClaimsSet.builder()
            .issuer("https://api.cinebook.dev")
            .subject(user.id().toString())
            .issuedAt(now)
            .expiresAt(now.plus(Duration.ofMinutes(15)))      // short-lived
            .claim("roles", user.roles())                    // ["USER"] or ["THEATER_ADMIN"]
            .build();
        return encoder.encode(JwtEncoderParameters.from(claims)).getTokenValue();
    }
}
`,
  quiz: [
    {
      questionText:
        "You configure `.requestMatchers(\"/api/admin/**\").hasRole(\"ROLE_THEATER_ADMIN\")`. What happens?",
      options: [
        "Works: it matches users with authority ROLE_THEATER_ADMIN",
        "It checks for ROLE_ROLE_THEATER_ADMIN, so every admin gets 403",
        "Spring Security throws IllegalArgumentException when building the config, because hasRole adds ROLE_ itself and rejects values that already start with it",
        "It falls back to hasAuthority automatically",
      ],
      correctOptionIndex: 2,
      explanation:
        "`hasRole(\"X\")` checks for the authority `ROLE_X`. Current Spring Security versions assert that the argument doesn't already start with `ROLE_` and fail fast, telling you to use hasAuthority instead. So the app fails on startup rather than silently returning 403s, and there's no automatic fallback. Use `hasRole(\"THEATER_ADMIN\")` or `hasAuthority(\"ROLE_THEATER_ADMIN\")`.",
    },
    {
      questionText:
        "Your code BCrypt-encodes \"secret123\" twice and gets two different strings. How do you check a login attempt?",
      options: [
        "Hash the attempt and compare it with equals(), and fix the encoder because it's broken",
        "Call passwordEncoder.matches(rawAttempt, storedHash). The salt is embedded in the stored hash and reused",
        "Store the salt in a separate column and concatenate before hashing",
        "Decrypt the stored hash and compare plaintexts",
      ],
      correctOptionIndex: 1,
      explanation:
        "BCrypt generates a random salt per encode and stores it inside the hash string (`$2a$10$<22-char salt><hash>`), so different outputs are expected. `matches()` reads the salt and cost from the stored hash, re-hashes the attempt with them and compares in constant time. Comparing two fresh hashes always fails. A separate salt column is unnecessary. BCrypt is one-way, so there's nothing to decrypt.",
    },
    {
      questionText:
        "You annotate `ShowAdminController.schedule()` with `@PreAuthorize(\"hasRole('THEATER_ADMIN')\")`, but a ROLE_USER token can still call it. URL rules only require `authenticated()`. What's the likely cause?",
      options: [
        "@PreAuthorize only works on service classes",
        "Method security isn't enabled: @EnableMethodSecurity is missing",
        "@PreAuthorize requires the ROLE_ prefix inside hasRole",
        "JWT tokens bypass method security",
      ],
      correctOptionIndex: 1,
      explanation:
        "Method-security annotations are applied by an AOP interceptor that `@EnableMethodSecurity` registers. Without it they're plain metadata and are ignored with no warning. They work on any Spring bean, controllers included. hasRole adds the prefix itself. JWT authentication fills the SecurityContext the interceptor reads, so it doesn't bypass anything.",
    },
    {
      questionText:
        "A user reports their phone was stolen and \"logs out everywhere\". Their 24-hour stateless JWT access token is still valid. What's the best design response?",
      options: [
        "Nothing can be done; that's the trade-off of JWTs",
        "Rotate the global signing key immediately",
        "Use short-lived access tokens (5–15 min) with server-side revocable refresh tokens, and optionally a denylist of jti values until they expire",
        "Switch the token to a cookie so the browser can delete it",
      ],
      correctOptionIndex: 2,
      explanation:
        "Stateless tokens can't be withdrawn on their own, so you limit the damage: short access-token TTLs, refresh tokens stored server-side (deleted on logout), and a small denylist (by `jti`, in Redis with TTL = remaining lifetime) for urgent cases. Rotating the global key logs out every user. Deleting a cookie only helps on the device you still have.",
    },
    {
      questionText: "Why is it acceptable to disable CSRF protection for this API?",
      options: [
        "CSRF only applies to GET requests",
        "JWTs are encrypted, so they can't be forged",
        "Auth is sent in the Authorization header, which browsers never attach automatically to cross-site requests, so a malicious page can't ride the user's credentials",
        "Spring Security 7 removed CSRF protection",
      ],
      correctOptionIndex: 2,
      explanation:
        "CSRF exploits credentials the browser sends *automatically*: cookies and HTTP basic auth. A bearer token in the Authorization header has to be added by your JavaScript, which a cross-site attacker can't do. CSRF targets state-changing requests, not GETs. JWTs are usually signed, not encrypted. Spring Security still has CSRF protection and enables it by default. If you move the JWT into a cookie, turn CSRF protection back on.",
    },
  ],
  resources: [
    {
      title: "Spring Security servlet architecture (filter chain)",
      url: "https://docs.spring.io/spring-security/reference/servlet/architecture.html",
      resourceType: "ARTICLE",
      sourceName: "Spring Security Docs",
      durationLabel: "15 min read",
      topicFocus: "SecurityFilterChain internals",
    },
    {
      title: "Password Storage (BCrypt, DelegatingPasswordEncoder)",
      url: "https://docs.spring.io/spring-security/reference/features/authentication/password-storage.html",
      resourceType: "ARTICLE",
      sourceName: "Spring Security Docs",
      durationLabel: "10 min read",
      topicFocus: "Adaptive hashing",
    },
    {
      title: "Introduction to Spring Method Security",
      url: "https://www.baeldung.com/spring-security-method-security",
      resourceType: "ARTICLE",
      sourceName: "Baeldung",
      durationLabel: "10 min read",
      topicFocus: "@PreAuthorize, SpEL",
    },
    {
      title: "Spring Security JWT authentication (search)",
      url: yt("Dan Vega Spring Security JWT"),
      resourceType: "YOUTUBE",
      sourceName: "Dan Vega",
      durationLabel: "~30 min",
      topicFocus: "OAuth2 resource server + JWT",
    },
    {
      title: "Spring Security fundamentals series (search)",
      url: yt("Laurentiu Spilca Spring Security fundamentals"),
      resourceType: "YOUTUBE",
      sourceName: "Laurentiu Spilca",
      durationLabel: "~1 hr",
      topicFocus: "Authentication & authorization internals",
    },
  ],
};

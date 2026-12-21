import { type SeedModule, yt } from "./types";

export const module5: SeedModule = {
  id: 5,
  slug: "security-rbac",
  orderIndex: 5,
  title: "Security & Role-Based Access Control",
  summary:
    "Secure the API with stateless JWT authentication and BCrypt password hashing. RBAC separates ROLE_USER (browse, hold and book seats) from ROLE_THEATER_ADMIN (add movies, schedule shows), with ownership checks on top.",
  fileName: "booking/security/SecurityConfig.java",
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

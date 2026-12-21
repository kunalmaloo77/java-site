import { type SeedModule, yt } from "./types";

export const module3: SeedModule = {
  id: 3,
  slug: "jpa-database-design",
  orderIndex: 3,
  title: "Database Design & Spring Data JPA",
  summary:
    "Map Theater, Screen, Show and Seat to PostgreSQL. Write seat-availability queries, paginate show listings, and fix the N+1 problem with @EntityGraph and JOIN FETCH.",
  fileName: "booking/persistence/ShowRepository.java",
  conceptMarkdown: `The seat map is the core of the system. The key design decision is separating the **physical seat** (row C, seat 4 of Screen 2, which never changes) from the **seat inventory for a specific show** (C4 at the 9:30pm show is HELD). Most booking bugs come from mixing the two up.

\`\`\`diagram
---
title: Relational model (PostgreSQL)
---
erDiagram
  theaters ||--o{ screens : has
  screens ||--o{ seats : has
  screens ||--o{ shows : hosts
  movies ||--o{ shows : "screened as"
  shows ||--o{ show_seats : has
  seats ||--o{ show_seats : "sold as"
  theaters {
    id id PK
    text name
    text city
  }
  screens {
    id id PK
    id theater_id FK
    text name
  }
  seats {
    id id PK
    id screen_id FK
    text row_label
    int number
    text category
  }
  movies {
    id id PK
    text title
    text language
    int runtime_min
  }
  shows {
    id id PK
    id screen_id FK
    id movie_id FK
    timestamptz starts_at
    numeric base_price
  }
  show_seats {
    id show_id FK, UK "unique with seat_id"
    id seat_id FK, UK
    text status "AVAILABLE, HELD or BOOKED"
    timestamptz held_until
    id booking_id
    int version
  }
\`\`\`

## Entity relationships

- \`Theater 1 ── * Screen\`: \`@OneToMany(mappedBy = "theater")\` on Theater, \`@ManyToOne\` on Screen. The **owning side** is the side with the foreign key (\`Screen.theater\`). Changes made only to the inverse collection are **not persisted**, so write a helper such as \`theater.addScreen(screen)\` that sets both sides.
- \`Show * ── 1 Movie\`: \`@ManyToOne(fetch = LAZY)\`. JPA defaults \`@ManyToOne\` and \`@OneToOne\` to **EAGER**, which quietly loads too much. Make them \`LAZY\` explicitly.
- \`ShowSeat\` is a real entity, not a join table. It has its own state (\`status\`, \`heldUntil\`, \`version\`) and is the row we lock in module 4.

## Querying seat availability

Derived queries (\`findByShowIdAndStatus\`) are fine for simple lookups. For anything more involved, write JPQL and **project straight into a record** so you don't load full entities:

\`\`\`java
@Query("""
    select new com.cinebook.booking.dto.SeatDto(concat(s.seat.rowLabel, s.seat.number), s.seat.category, s.price)
    from ShowSeat s
    where s.show.id = :showId and s.status = 'AVAILABLE'
    order by s.seat.rowLabel, s.seat.number
    """)
List<SeatDto> findAvailableSeats(long showId);
\`\`\`

Use a **native query** when you need PostgreSQL-specific features, such as \`FOR UPDATE SKIP LOCKED\` for the hold-expiry sweeper (module 6). Bulk \`update\`/\`delete\` queries need \`@Modifying\`.

## Pagination & sorting

The "shows in Mumbai this weekend" listing can have thousands of rows. \`Pageable\` adds \`LIMIT/OFFSET\` and \`ORDER BY\`. \`Page<T>\` also runs a \`count(*)\` query so it can report the total. \`Slice<T>\` skips the count and just tells you whether there's a next page, which is cheaper for infinite scroll. For very deep pages, switch to **keyset pagination** (\`where starts_at > :lastSeen order by starts_at limit 20\`). Spring Data supports this with \`ScrollPosition\` / \`Window<T>\`.

## The N+1 query problem

\`\`\`diagram
---
title: N+1 in the now-showing page
---
sequenceDiagram
  participant A as Application
  participant DB as PostgreSQL
  A->>DB: SELECT * FROM shows ... LIMIT 50
  DB-->>A: 50 shows (1 query)
  loop once per show (N more queries)
    A->>DB: SELECT * FROM movies WHERE id = ?
    DB-->>A: 1 movie
  end
  Note over A,DB: Fix: fetch the association in the same query
  A->>DB: SELECT s.*, m.* FROM shows s JOIN movies m ON m.id = s.movie_id
  DB-->>A: shows with movies (1 query)
\`\`\`

A lazy association is loaded the first time you touch it, *once per parent row*. Fixes:

1. **\`JOIN FETCH\`** in JPQL: \`select s from Show s join fetch s.movie where ...\`
2. **\`@EntityGraph(attributePaths = {"movie", "screen.theater"})\`** on the repository method. It's declarative and works with derived queries.
3. **DTO projections**: select only the columns the screen needs.
4. \`hibernate.default_batch_fetch_size=50\`: turns N queries into about N/50 \`IN (...)\` queries. A good safety net.

> **Careful:** \`JOIN FETCH\` on a *collection* combined with pagination makes Hibernate paginate **in memory** (warning HHH90003004). Paginate parent IDs first, then fetch the children for those IDs.

## Make problems visible

Turn on \`spring.jpa.properties.hibernate.generate_statistics=true\` in dev, or assert query counts in tests, so N+1 regressions fail the build. Keep \`spring.jpa.open-in-view=false\`. Leaving it on hides lazy-loading problems by letting queries run during JSON serialization.
`,
  javaCodeSnippet: `package com.cinebook.booking.persistence;

import jakarta.persistence.*;
import org.springframework.data.domain.*;
import org.springframework.data.jpa.repository.*;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.*;

// ---- Theater.java -----------------------------------------------------
@Entity
@Table(name = "theaters")
public class Theater {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private String name;
    private String city;

    @OneToMany(mappedBy = "theater", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<Screen> screens = new ArrayList<>();

    public void addScreen(Screen screen) {          // keep BOTH sides in sync
        screens.add(screen);
        screen.setTheater(this);
    }
    protected Theater() {}                          // JPA needs a no-arg constructor
}

// ---- Show.java --------------------------------------------------------
@Entity
@Table(name = "shows", indexes = @Index(name = "idx_show_screen_time", columnList = "screen_id, starts_at"))
public class Show {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)   // default would be EAGER
    @JoinColumn(name = "movie_id")
    private Movie movie;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "screen_id")
    private Screen screen;

    private LocalDateTime startsAt;
    protected Show() {}
}

// ---- ShowSeat.java (seat inventory for one show) -----------------------
@Entity
@Table(name = "show_seats",
       uniqueConstraints = @UniqueConstraint(columnNames = {"show_id", "seat_id"}))
public class ShowSeat {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "show_id")
    private Show show;

    @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "seat_id")
    private Seat seat;

    @Enumerated(EnumType.STRING)
    private SeatStatus status = SeatStatus.AVAILABLE;

    private BigDecimal price;                        // show-specific price (recliner vs executive)
    private LocalDateTime heldUntil;

    @Version                                         // used for optimistic locking in module 4
    private long version;
}

// ---- ShowRepository.java ----------------------------------------------
public interface ShowRepository extends JpaRepository<Show, Long> {

    // Fixes N+1: movie, screen and theater are loaded in ONE query
    @EntityGraph(attributePaths = {"movie", "screen", "screen.theater"})
    Page<Show> findByScreenTheaterCityAndStartsAtBetween(
            String city, LocalDateTime from, LocalDateTime to, Pageable pageable);

    @Query("""
           select s from Show s
           join fetch s.movie m
           where m.id = :movieId and s.startsAt > :now
           order by s.startsAt
           """)
    List<Show> upcomingShowsForMovie(long movieId, LocalDateTime now);
}

// ---- ShowSeatRepository.java ------------------------------------------
public interface ShowSeatRepository extends JpaRepository<ShowSeat, Long> {

    @Query("""
           select new com.cinebook.booking.dto.SeatDto(
               concat(ss.seat.rowLabel, ss.seat.number), ss.seat.category, ss.price)
           from ShowSeat ss
           where ss.show.id = :showId and ss.status = com.cinebook.booking.SeatStatus.AVAILABLE
           order by ss.seat.rowLabel, ss.seat.number
           """)
    List<SeatDto> findAvailableSeats(long showId);

    @Query(value = "select count(*) from show_seats where show_id = :showId and status = 'AVAILABLE'",
           nativeQuery = true)
    int countAvailable(long showId);

    @Modifying(clearAutomatically = true)
    @Query("update ShowSeat ss set ss.status = 'AVAILABLE', ss.heldUntil = null " +
           "where ss.status = 'HELD' and ss.heldUntil < :now")
    int releaseExpiredHolds(LocalDateTime now);
}

// Usage: page 0, 20 per page, earliest first
// showRepository.findByScreenTheaterCityAndStartsAtBetween("Mumbai", from, to,
//         PageRequest.of(0, 20, Sort.by("startsAt").ascending()));
`,
  quiz: [
    {
      questionText:
        "The \"Now Showing\" endpoint loads 50 shows, then the JSON mapper calls `show.getMovie().getTitle()` for each one (Movie is LAZY). How many SQL queries run?",
      options: [
        "1: Hibernate joins lazily-loaded associations automatically",
        "2: one for shows, one batched query for all movies",
        "Up to 51: one for the shows plus one per distinct movie",
        "0 extra: LAZY associations are loaded at startup",
      ],
      correctOptionIndex: 2,
      explanation:
        "That's the N+1 problem. Each lazy proxy runs its own SELECT the first time it's accessed (one per distinct movie, since the persistence context de-duplicates). You'd only get 2 queries if you configured `default_batch_fetch_size` or used an entity graph or JOIN FETCH. Hibernate never joins lazy associations by itself, and LAZY means *on access*, not at startup.",
    },
    {
      questionText:
        "This code saves a new Screen, but `screens.theater_id` ends up NULL. Why?",
      codeSnippet: `Theater t = theaterRepository.findById(1L).orElseThrow();
Screen s = new Screen("Audi 4");
t.getScreens().add(s);          // Theater.screens is @OneToMany(mappedBy = "theater")
screenRepository.save(s);`,
      options: [
        "The theater wasn't saved again after modifying the list",
        "Screen.theater (the owning side, which has the FK) was never set; the inverse collection is ignored when writing the FK",
        "@OneToMany needs @JoinColumn to work at all",
        "The transaction needs Propagation.REQUIRES_NEW",
      ],
      correctOptionIndex: 1,
      explanation:
        "With `mappedBy`, Hibernate only reads the **owning side** (`Screen.theater`) to decide the foreign key value. Adding to `Theater.screens` changes your Java objects but not the FK. Fix: set `s.setTheater(t)`, ideally inside an `addScreen` helper that updates both sides. Saving the theater again wouldn't help. `@JoinColumn` on the inverse side would create a different (unidirectional) mapping. Propagation has nothing to do with it.",
    },
    {
      questionText: "What is the default fetch type of `@ManyToOne` in JPA?",
      options: ["LAZY", "EAGER", "It depends on whether the FK is nullable", "SUBSELECT"],
      correctOptionIndex: 1,
      explanation:
        "The JPA spec defaults `@ManyToOne` and `@OneToOne` to EAGER, and `@OneToMany` and `@ManyToMany` to LAZY. EAGER to-one associations cause surprise joins or extra selects on every query, so set `fetch = FetchType.LAZY` explicitly and fetch what each use case needs. Nullability doesn't change the default, and SUBSELECT is a Hibernate fetch *mode*, not a JPA fetch type.",
    },
    {
      questionText:
        "You call this repository method from a @Transactional service. What happens?",
      codeSnippet: `@Query("update ShowSeat ss set ss.status = 'AVAILABLE' where ss.heldUntil < :now")
int releaseExpiredHolds(LocalDateTime now);`,
      options: [
        "It runs and returns the number of updated rows",
        "It fails: Spring Data treats it as a select, and Hibernate rejects running an update that way",
        "It silently does nothing because JPQL can't update",
        "It updates only seats already loaded in the persistence context",
      ],
      correctOptionIndex: 1,
      explanation:
        "Without `@Modifying`, Spring Data runs the query with `getResultList()`/`getSingleResult()`, and Hibernate refuses to execute a DML statement as a selection query (you'll see an exception such as \"Expecting a SELECT Query\" or \"Not supported for DML operations\"). Add `@Modifying` (and usually `clearAutomatically = true` so stale entities aren't reused). JPQL can do bulk updates, and they bypass the persistence context entirely.",
    },
    {
      questionText:
        "To list theaters with their screens, you write `select t from Theater t join fetch t.screens` with `PageRequest.of(0, 20)`. What does Hibernate do?",
      options: [
        "Adds LIMIT 20 to the SQL and returns 20 theaters",
        "Throws an exception immediately",
        "Fetches every matching row, then paginates in memory and logs HHH90003004",
        "Returns 20 rows of the join, so you may get fewer than 20 theaters",
      ],
      correctOptionIndex: 2,
      explanation:
        "A LIMIT on a collection join limits *rows*, not parents, which would truncate a theater's screens. So Hibernate drops the LIMIT, loads everything and paginates in memory, logging HHH90003004. On a big table that can run out of memory. It only throws if you enable `hibernate.query.fail_on_pagination_over_collection_fetch`. Fix: page the theater IDs first, then fetch the screens with `where t.id in :ids`.",
    },
  ],
  resources: [
    {
      title: "The N+1 query problem with JPA and Hibernate",
      url: "https://vladmihalcea.com/n-plus-1-query-problem/",
      resourceType: "ARTICLE",
      sourceName: "Vlad Mihalcea",
      durationLabel: "12 min read",
      topicFocus: "Detecting & fixing N+1",
    },
    {
      title: "Spring Data JPA: Named Entity Graphs",
      url: "https://www.baeldung.com/spring-data-jpa-named-entity-graphs",
      resourceType: "ARTICLE",
      sourceName: "Baeldung",
      durationLabel: "7 min read",
      topicFocus: "@EntityGraph",
    },
    {
      title: "JPA Query Methods reference",
      url: "https://docs.spring.io/spring-data/jpa/reference/jpa/query-methods.html",
      resourceType: "ARTICLE",
      sourceName: "Spring Data Docs",
      durationLabel: "20 min read",
      topicFocus: "Derived queries, @Query, @Modifying",
    },
    {
      title: "Pagination and Sorting using Spring Data JPA",
      url: "https://www.baeldung.com/spring-data-jpa-pagination-sorting",
      resourceType: "ARTICLE",
      sourceName: "Baeldung",
      durationLabel: "8 min read",
      topicFocus: "Pageable, Page vs Slice",
    },
    {
      title: "Spring Data JPA relationships & fetching (search)",
      url: yt("Java Brains Spring Data JPA relationships"),
      resourceType: "YOUTUBE",
      sourceName: "Java Brains",
      durationLabel: "~40 min",
      topicFocus: "Entity mapping fundamentals",
    },
  ],
};

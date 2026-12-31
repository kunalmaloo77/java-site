import { type SeedModule, yt } from "./types";

export const module3: SeedModule = {
  id: 3,
  slug: "jpa-database-design",
  orderIndex: 3,
  title: "Database Design & Spring Data JPA",
  summary:
    "Map Theater, Screen, Show and Seat to PostgreSQL. Write seat-availability queries, paginate show listings, and fix the N+1 problem with @EntityGraph and JOIN FETCH.",
  fileName: "booking/persistence/ShowRepository.java",
  lesson: {
    problem: `CineBook needs a database that can answer two questions all day long:

1. *Which seats are free for this show?*
2. *What's playing in Mumbai this weekend?*

**What the business needs**

- The same physical seat is sold again for every show in that hall.
- Prices vary by show and seat category.
- The city listing loads quickly, with the movie, screen and theater names on every row.

**What makes it hard**

- A hall of 250 seats with 5 shows a day creates 1,250 sellable seats per day.
- The listing pulls from four tables, and JPA makes it easy to trigger queries without noticing.`,
    naive: `A beginner maps what they can see: a hall has seats, and a seat is free or taken.

\`\`\`java
@Entity
public class Seat {
    @Id @GeneratedValue private Long id;
    private String label;                  // "C4"
    private boolean booked;                // free or taken

    @ManyToOne private Screen screen;
}

@Service
public class ListingService {
    public List<ShowCard> showsIn(String city) {
        return showRepository.findAll().stream()
            .filter(s -> s.getScreen().getTheater().getCity().equals(city))
            .map(s -> new ShowCard(s.getMovie().getTitle(),
                                   s.getScreen().getTheater().getName(),
                                   s.getStartsAt()))
            .toList();
    }
}
\`\`\`

**Why it looks right:** the classes match the real world, and with one show and ten rows of test data both features work instantly.`,
    failure: `### Failure 1: one sale blocks every show

| Time | Event | \`seats\` row for C4 |
|---|---|---|
| 10:00 | Asha books C4 for the 6:00pm show | \`booked = true\` |
| 10:05 | Ravi opens the 9:30pm show | C4 appears **taken** |
| Next day | Someone resets the flags for the new day | Asha's sale can no longer be seen |

The flag answers "is this seat taken?", but the real question is "is this seat taken **for this show**?" There is nowhere to store that.

### Failure 2: the listing gets slower with every show

\`findAll()\` loads every show in every city and filters in Java. Then each step through an association can start another query:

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

Fifty shows with fifty different movies cost 51 queries, before counting screens and theaters. At 2 ms each that's over 100 ms spent waiting, and it grows with the data. It never shows up with ten rows on a laptop.

**Root cause:** the model describes the building and not what is being sold, and the code hides how many queries it runs.`,
    improved: `| Failure | Fix |
|---|---|
| One flag for all shows | \`ShowSeat\`: one row per seat **per show**, with its own status and price |
| The same seat added twice to a show | \`UNIQUE (show_id, seat_id)\` in the database |
| Loading every city | The city and date filters move into the query |
| N+1 queries | \`@EntityGraph\` fetches movie, screen and theater together |
| Loading entities just to show a list | A projection straight into \`SeatDto\` |

\`Seat\` still exists, but it now holds only what never changes: row, number and category. Everything that changes during a sale lives in \`ShowSeat\`, and that is the row module 4 will lock.`,
    tradeoffs: `| Decision | Choose it when | Choose something else when |
|---|---|---|
| **A \`show_seats\` row for every seat** | You need a row to lock and simple queries | Venues are huge and mostly empty. Store only held and sold seats |
| **\`@EntityGraph\` / \`JOIN FETCH\`** | You need entities plus their to-one associations | You're fetching a collection with pagination. Load ids first |
| **DTO projection** | The result is read-only: lists, search, reports | You'll modify the result and want dirty checking |
| **\`default_batch_fetch_size\`** | As a safety net across the whole app | As a replacement for fixing a hot query |
| **\`Page\` with offset** | Users need page numbers and a total | Deep or endless scrolling. Use keyset pagination |
| **JPA** | You load objects, apply rules and save them | Reports and bulk work. Use SQL through \`JdbcClient\` or jOOQ |

### Costs to know about

- Creating a show now inserts hundreds of rows. Use JDBC batching or a single \`INSERT ... SELECT\`.
- Lazy associations need an open session. With \`open-in-view=false\`, a missing fetch fails loudly with \`LazyInitializationException\`. That's better than a slow page nobody notices.`,
    exercise: {
      brief: `**The task:** the city listing becomes an endless scroll. Offset pagination gets slower the further people scroll, and it skips or repeats shows when new ones are added. Replace it with **keyset pagination**.

Many shows start at exactly 6:00pm, and that is the part that catches people out.`,
      acceptanceCriteria: [
        `Each page runs exactly **one** SQL statement, whatever the page size.`,
        `Shows that start at the same time are never skipped or repeated across pages.`,
        `There is no \`count(*)\` query, and the response still says whether another page exists.`,
        `The first page and later pages use the same repository method.`,
        `A test proves the query count.`,
      ],
      starterCode: `public record ShowCard(long id, String movie, String theater, LocalDateTime startsAt) {}
public record Cursor(LocalDateTime startsAt, long id) {}
public record ShowSlice(List<ShowCard> items, Cursor next) {}   // next == null on the last page

public interface ShowRepository extends JpaRepository<Show, Long> {
    // TODO: one query that takes a cursor position and a Limit
}

@Service
class CityListingService {
    static final int PAGE_SIZE = 20;

    @Transactional(readOnly = true)
    public ShowSlice list(String city, Cursor after) {   // after == null for the first page
        // TODO
        throw new UnsupportedOperationException();
    }
}`,
      hints: [
        `If you continue from \`startsAt > :last\`, you skip the remaining 6:00pm shows. If you use \`>=\`, you repeat some. The sort needs a unique tie-breaker: \`order by s.startsAt, s.id\`.`,
        `The condition has to match the sort order: later start time, **or** the same start time and a higher id.`,
        `To find out whether there is a next page without counting, ask for \`PAGE_SIZE + 1\` rows. If you get the extra one, there is more. Drop it before returning.`,
      ],
      solution: `\`\`\`java
@Query("""
       select s from Show s
       join fetch s.movie
       join fetch s.screen sc
       join fetch sc.theater t
       where t.city = :city
         and (s.startsAt > :startsAt or (s.startsAt = :startsAt and s.id > :id))
       order by s.startsAt, s.id
       """)
List<Show> findAfter(String city, LocalDateTime startsAt, long id, Limit limit);

@Transactional(readOnly = true)
public ShowSlice list(String city, Cursor after) {
    Cursor from = after != null ? after : new Cursor(LocalDateTime.now(clock), 0);
    List<Show> rows = shows.findAfter(city, from.startsAt(), from.id(), Limit.of(PAGE_SIZE + 1));

    boolean hasNext = rows.size() > PAGE_SIZE;
    List<Show> page = hasNext ? rows.subList(0, PAGE_SIZE) : rows;
    Cursor next = hasNext ? new Cursor(page.getLast().getStartsAt(), page.getLast().getId()) : null;
    return new ShowSlice(page.stream().map(this::toCard).toList(), next);
}
\`\`\`

\`Limit\` is \`org.springframework.data.domain.Limit\`. Only to-one associations are fetched here, so the row limit runs in SQL and not in memory.

The query-count test needs \`hibernate.generate_statistics=true\`:

\`\`\`java
Statistics stats = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
stats.clear();
listing.list("Mumbai", null);
assertThat(stats.getPrepareStatementCount()).isEqualTo(1);
\`\`\`

**Go further:** which index supports this query? \`starts_at\` is on \`shows\`, but \`city\` is on \`theaters\`. Run \`EXPLAIN ANALYZE\` with realistic data, then decide whether copying the city onto \`shows\` is worth it.`,
    },
  },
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

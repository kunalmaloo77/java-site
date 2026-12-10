/**
 * Tiny dependency-free tokenizer for the languages used in the course (Java, SQL, YAML, properties).
 * Good enough for high-contrast teaching snippets; not a full parser.
 */
export type TokenType =
  | "comment"
  | "string"
  | "annotation"
  | "keyword"
  | "type"
  | "number"
  | "function"
  | "operator"
  | "punct"
  | "plain";

export type Token = { type: TokenType; text: string };

const JAVA_KEYWORDS = new Set(
  (
    "abstract assert boolean break byte case catch char class const continue default do double else enum " +
    "extends final finally float for goto if implements import instanceof int interface long native new " +
    "package private protected public return short static strictfp super switch synchronized this throw " +
    "throws transient try void volatile while var record sealed permits non-sealed yield when true false null"
  ).split(" "),
);

const SQL_KEYWORDS = new Set(
  (
    "select from where and or not in is null update set insert into values delete create table index unique " +
    "primary key references default check order by group having limit offset join left right inner outer on " +
    "as distinct for skip locked nowait returning union all exists between like begin commit rollback " +
    "transaction isolation level read committed repeatable serializable bigserial bigint text numeric timestamptz " +
    "uuid jsonb boolean interval now count max min sum using exclude gist with"
  ).split(" "),
);

type Lang = "java" | "sql" | "yaml" | "text";

export function normalizeLang(lang?: string | null): Lang {
  const l = (lang ?? "").toLowerCase();
  if (["java", "kotlin", "groovy"].includes(l)) return "java";
  if (["sql", "pgsql", "postgres", "postgresql"].includes(l)) return "sql";
  if (["yaml", "yml", "properties", "props"].includes(l)) return "yaml";
  return l === "" ? "java" : "text";
}

/** Heuristic for snippets without a declared language (DB rows only store code). */
export function guessLang(code: string): Lang {
  const head = code.trimStart().slice(0, 400).toLowerCase();
  if (/^(create|select|update|insert|delete|alter|with)\b/.test(head)) return "sql";
  if (/^[a-z][\w.-]*:\s*(\S|$)/m.test(head) && !/[;{}]/.test(head.split("\n")[0] ?? "")) {
    if (!/\b(class|public|record|void|return)\b/.test(head)) return "yaml";
  }
  if (/[─│┌└►▼]/.test(code)) return "text";
  return "java";
}

export function tokenize(code: string, lang: Lang): Token[] {
  if (lang === "text") return [{ type: "plain", text: code }];
  const tokens: Token[] = [];
  let i = 0;
  const push = (type: TokenType, text: string) => {
    const last = tokens[tokens.length - 1];
    if (last && last.type === type && (type === "plain" || type === "punct")) last.text += text;
    else tokens.push({ type, text });
  };

  while (i < code.length) {
    const rest = code.slice(i);
    let m: RegExpMatchArray | null;

    // Comments
    if (lang === "java" && rest.startsWith("/*")) {
      const end = code.indexOf("*/", i + 2);
      const stop = end === -1 ? code.length : end + 2;
      push("comment", code.slice(i, stop));
      i = stop;
      continue;
    }
    if ((lang === "java" && rest.startsWith("//")) || (lang === "sql" && rest.startsWith("--")) || (lang === "yaml" && rest.startsWith("#"))) {
      const end = code.indexOf("\n", i);
      const stop = end === -1 ? code.length : end;
      push("comment", code.slice(i, stop));
      i = stop;
      continue;
    }
    // Java text blocks
    if (lang === "java" && rest.startsWith('"""')) {
      const end = code.indexOf('"""', i + 3);
      const stop = end === -1 ? code.length : end + 3;
      push("string", code.slice(i, stop));
      i = stop;
      continue;
    }
    // Strings / chars
    if ((m = rest.match(/^"(?:[^"\\\n]|\\.)*"?/)) || (m = rest.match(/^'(?:[^'\\\n]|\\.)*'?/))) {
      push("string", m[0]);
      i += m[0].length;
      continue;
    }
    // Annotations
    if (lang === "java" && (m = rest.match(/^@[A-Za-z_][\w.]*/))) {
      push("annotation", m[0]);
      i += m[0].length;
      continue;
    }
    // YAML keys
    if (lang === "yaml" && (m = rest.match(/^[A-Za-z_][\w.-]*(?=\s*:)/)) && (i === 0 || /[\n ]/.test(code[i - 1]))) {
      push("keyword", m[0]);
      i += m[0].length;
      continue;
    }
    // Numbers
    if ((m = rest.match(/^\b\d[\d_]*(?:\.\d+)?[LlFfDd]?\b/))) {
      push("number", m[0]);
      i += m[0].length;
      continue;
    }
    // Words
    if ((m = rest.match(/^[A-Za-z_$][\w$]*/))) {
      const w = m[0];
      const next = code.slice(i + w.length).match(/^\s*\(/);
      if (lang === "java" && JAVA_KEYWORDS.has(w)) push("keyword", w);
      else if (lang === "sql" && SQL_KEYWORDS.has(w.toLowerCase())) push("keyword", w);
      else if (lang === "java" && /^[A-Z]/.test(w)) push(w.length > 1 && /^[A-Z0-9_]+$/.test(w) ? "number" : "type", w); // CONSTANTS vs Types
      else if (next) push("function", w);
      else push("plain", w);
      i += w.length;
      continue;
    }
    if ((m = rest.match(/^(?:->|::|==|!=|<=|>=|&&|\|\||[+\-*/%=<>!?&|^~])/))) {
      push("operator", m[0]);
      i += m[0].length;
      continue;
    }
    if (/[{}()[\];,.]/.test(code[i])) {
      push("punct", code[i]);
      i++;
      continue;
    }
    push("plain", code[i]);
    i++;
  }
  return tokens;
}

export const TOKEN_CLASS: Record<TokenType, string> = {
  comment: "text-zinc-500 italic",
  string: "text-amber-300",
  annotation: "text-fuchsia-400",
  keyword: "text-sky-400",
  type: "text-emerald-300",
  number: "text-orange-300",
  function: "text-yellow-200",
  operator: "text-zinc-300",
  punct: "text-zinc-400",
  plain: "text-zinc-100",
};

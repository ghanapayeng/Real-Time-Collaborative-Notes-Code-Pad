// Wandbox uses prog.java. Preserve source positions and avoid changing nested
// types, methods, comments and strings while relaxing top-level visibility.
export function javaSubmission(source) {
  let depth = 0;
  const tokens =
    /\/\*[\s\S]*?\*\/|\/\/[^\n]*|"""[\s\S]*?"""|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[{}]|\bpublic\b/g;
  return source.replace(tokens, (token) => {
    if (token === "{") depth++;
    if (token === "}") depth--;
    return token === "public" && depth === 0 ? "      " : token;
  });
}

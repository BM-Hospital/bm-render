// The type of a stylesheet imported as text (`?inline`), for apps without `vite/client` types.
declare module '*.css?inline' {
  const css: string;
  export default css;
}

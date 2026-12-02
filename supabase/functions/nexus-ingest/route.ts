export function functionRoute(pathname: string, functionName: string): string {
  const segments = pathname.split("/").filter(Boolean);
  const functionIndex = segments.lastIndexOf(functionName);
  return functionIndex >= 0
    ? "/" + segments.slice(functionIndex + 1).join("/")
    : pathname || "/";
}

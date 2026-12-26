import { isAbsoluteRemote, resolveRemote } from "../../../remote-path";
import { userError } from "../../../user-error";

export function resolveProjectDestination(path: string): string {
  if (/[\x00-\x1f]/.test(path)) throw userError("srv_path_not_absolute");
  const trimmed = path.trim();
  if (path !== trimmed) {
    if (isAbsoluteRemote(trimmed))
      throw userError("srv_project_path_whitespace");
    throw userError("srv_path_not_absolute");
  }
  if (!isAbsoluteRemote(path)) throw userError("srv_path_not_absolute");
  const destination = resolveRemote(path);
  if (destination !== destination.trim())
    throw userError("srv_project_path_whitespace");
  return destination;
}

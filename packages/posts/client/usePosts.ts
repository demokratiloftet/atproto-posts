import { useEffect, useState } from "react";
import type { Post } from "../shared/types.ts";

/** Three states a fetch can be in. Matches the pattern used across the toolkit. */
export type Loadable<T> =
  { status: "loading" } | { status: "error" } | { status: "ready"; data: T };

export type UsePostsOptions = {
  /**
   * Loader invoked on mount and whenever `dependencies` changes. Receives an
   * `AbortSignal` the caller should forward to `fetch` or pass to the server
   * helper so a pending request can be cancelled on unmount.
   */
  load: (signal: AbortSignal) => Promise<Post[]>;
  /**
   * Values that trigger a reload when they change, with the same semantics as
   * a React `useEffect` dependency list. Defaults to an empty list — the
   * loader runs once on mount.
   */
  dependencies?: ReadonlyArray<unknown>;
};

/**
 * React hook that calls `load` and exposes its state as `loading`, `error`
 * or `ready`. Cancels in-flight requests on unmount and on dependency change.
 *
 * The hook deliberately does not know how posts are fetched. The app wires
 * `load` to its own backend, its own cache, or `listPosts` from the server
 * entry point — whatever fits its architecture.
 */
export function usePosts({
  load,
  dependencies = [],
}: UsePostsOptions): Loadable<Post[]> {
  const [state, setState] = useState<Loadable<Post[]>>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });

    load(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setState({ status: "ready", data });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof DOMException && error.name === "AbortError")
          return;
        setState({ status: "error" });
      });

    return () => controller.abort();
    // The caller controls when to reload via the `dependencies` list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, dependencies);

  return state;
}

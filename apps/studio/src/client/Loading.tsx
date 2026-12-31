import { Loader } from "@mantine/core";

/** In the middle of the space it has. It only shows up when loading takes a moment, so quick pages don't flicker. */
export const Loading = ({ page = false }: { page?: boolean }) => (
  <div className={page ? "loading loading-page" : "loading"} role="status" aria-label="Loading">
    <Loader />
  </div>
);

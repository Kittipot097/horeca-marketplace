import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api } from "./api";

const EXPLAIN_AFTER_MS = 2000;
const ASK_AGAIN_MS = 3000;
const GIVE_UP_AFTER = 40;

/**
 * The free servers sleep when nobody visits. This wakes both at once, says why it is slow, and then
 * reloads whatever failed meanwhile. When the servers are already awake nothing is shown.
 */
export function WakeUpNotice() {
  const client = useQueryClient();
  const [slow, setSlow] = useState(false);
  const { isPending, isSuccess } = useQuery({
    queryKey: ["awake"],
    queryFn: api.awake,
    retry: GIVE_UP_AFTER,
    retryDelay: ASK_AGAIN_MS,
    staleTime: Infinity,
  });

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), EXPLAIN_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (isSuccess) void client.refetchQueries({ predicate: (query) => query.state.status === "error" });
  }, [client, isSuccess]);

  return (
    <div role="status">
      {isPending && slow && (
        <p className="note wake">The demo runs on free servers that sleep when nobody visits. They are waking up, which takes about a minute.</p>
      )}
    </div>
  );
}

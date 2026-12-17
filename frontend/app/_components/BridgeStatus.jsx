"use client";

import { useEffect, useState } from "react";
import { apiGet } from "@/lib/api/client";

export default function BridgeStatus({ id }) {
  const [status, setStatus] = useState(null);

  useEffect(() => {
    if (!id) return;
    let active = true;

    apiGet(`/bridge/${id}`)
      .then((result) => {
        if (active) setStatus(result.status);
      })
      .catch(() => {
        if (active) setStatus("STATUS_UNAVAILABLE");
      });

    return () => {
      active = false;
    };
  }, [id]);

  if (!id) return null;

  return <p>Bridge status: {status ?? "loading"}</p>;
}

"use client";
import React, { useEffect, useState } from "react";
import dayjs from "dayjs";
import duration from "dayjs/plugin/duration";

dayjs.extend(duration);

function formatCountdown(fromDate, toDate) {
  const diffMs = dayjs(toDate).diff(dayjs(fromDate));
  if (diffMs <= 0) return "0D:00H:00M";

  const dur = dayjs.duration(diffMs);
  const days = String(Math.floor(dur.asDays()));
  const hours = String(dur.hours()).padStart(2, "0");
  const minutes = String(dur.minutes()).padStart(2, "0");

  return `${days}D:${hours}H:${minutes}M`;
}

const Countdown = ({ targetDate }) => {
  const [, setTick] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => setTick((tick) => tick + 1), 1000);
    return () => clearInterval(interval);
  }, []);

  const countdown =
    !targetDate || !dayjs(targetDate).isValid()
      ? "0D:00H:00M"
      : formatCountdown(dayjs(), targetDate);

  return <div>{countdown}</div>;
};

export default React.memo(Countdown);

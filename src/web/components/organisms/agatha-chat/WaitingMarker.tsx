import { Marker, MarkerContent, MarkerIcon } from "@/components/ui/marker";
import { useEffect, useState } from "react";
import { useI18n } from "../../../i18n";
import { AstroidIcon } from "../../icons/astroid";

const SECONDS_BEFORE_COUNTER = 3;

export function WaitingMarker() {
  const { t } = useI18n();
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <Marker render={<output />}>
      <MarkerIcon>
        <AstroidIcon aria-hidden="true" />
      </MarkerIcon>
      <MarkerContent>
        <span className="shimmer motion-reduce:shimmer-none">{t("ai.sending")}</span>
        {seconds >= SECONDS_BEFORE_COUNTER && (
          <span aria-hidden="true" className="tabular-nums">
            {" "}
            {seconds} s
          </span>
        )}
      </MarkerContent>
    </Marker>
  );
}

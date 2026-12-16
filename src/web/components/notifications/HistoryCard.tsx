import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "../../i18n";
import type { ProposalView } from "../../lib/api";

export function HistoryCard({ proposal }: { proposal: ProposalView }) {
  const { t, timestamp } = useI18n();
  const approved = proposal.status === "approved";

  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle className="[overflow-wrap:anywhere]">{proposal.summary}</CardTitle>
        <CardAction>
          <Badge variant={approved ? "default" : "outline"}>
            {approved ? t("proposalStatus.approved") : t("proposalStatus.rejected")}
          </Badge>
        </CardAction>
        <CardDescription className="tabular-nums">{timestamp(proposal.createdAt)}</CardDescription>
      </CardHeader>
    </Card>
  );
}

"use client";

import { requestToJoinTribe } from "@/components/actions/requestToJoinTribe";
import { Button } from "@/components/ui/button";
import { Check, Loader2 } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";

const JoinTribeButton: React.FC<{
  tribe: { id: string; name: string };
  requestPending: boolean;
}> = ({ tribe, requestPending }) => {
  const [requested, setRequested] = useState(requestPending);
  const [isPending, startTransition] = useTransition();

  const requestJoin = () =>
    startTransition(async () => {
      const result = await requestToJoinTribe(tribe.id);
      if (result.success) {
        setRequested(true);
        toast.success(`Request sent to ${tribe.name}`);
      } else {
        toast.error("Couldn't send your request. Try again in a moment.");
      }
    });

  return (
    <Button
      onClick={requestJoin}
      disabled={requested || isPending}
      className="min-h-11 sm:min-h-9"
    >
      {isPending ? <Loader2 className="animate-spin" /> : requested ? <Check /> : null}
      {requested ? "Requested" : "Request to join"}
    </Button>
  );
};

export default JoinTribeButton;

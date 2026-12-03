// The AI consent question (AiConsent.kt), shown over whatever asked for it.

import { useId } from "react";
import { AI_CONSENT_BODY, AI_CONSENT_TITLE, answerConsent, consentPrompt } from "../cloud/oracleTransport";
import { useObservable } from "../state/observable";
import { Button, Dialog, DialogActions, Display, Muted } from "../ui/components/ui";

export function ConsentDialog() {
  const asking = useObservable(consentPrompt);
  const title = useId();
  return (
    <Dialog open={asking === "asking"} onClose={() => answerConsent(false)} labelledBy={title}>
      <Display size={22} as="h2" id={title}>
        {AI_CONSENT_TITLE}
      </Display>
      <Muted>{AI_CONSENT_BODY}</Muted>
      <DialogActions>
        <Button variant="outline" onClick={() => answerConsent(false)}>
          Not now
        </Button>
        <Button onClick={() => answerConsent(true)}>Allow</Button>
      </DialogActions>
    </Dialog>
  );
}

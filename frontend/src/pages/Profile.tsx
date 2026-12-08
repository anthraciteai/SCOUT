import { card, subtitle, textMeta } from "../ui";
import { useToast } from "../toast";
import ConfirmBox from "../components/ConfirmBox";
import RerankDialog from "../components/RerankDialog";
import { confirmCopyFor } from "./profile/helpers";
import { useProfileData } from "./profile/useProfileData";
import { useMeUpdate } from "./profile/useMeUpdate";
import MeResumeCard from "./profile/cards/MeResumeCard";
import MeVersionsCard from "./profile/cards/MeVersionsCard";
import UpdateMeCard from "./profile/cards/UpdateMeCard";
import MatchTagsCard from "./profile/cards/MatchTagsCard";
import CompanyPackCard from "./profile/cards/CompanyPackCard";
import AllProfilesCard from "./profile/cards/AllProfilesCard";
import MatcherKeywordsCard from "./profile/cards/MatcherKeywordsCard";

export default function Profile() {
  const toast = useToast();
  const pd = useProfileData(toast);
  const upd = useMeUpdate(toast, {
    setText: pd.setText,
    reload: pd.reload,
    setStep: pd.setStep,
    toastPublish: pd.toastPublish,
  });

  const { step, looksLikeStub, meChars, pending, setPending, busy, ranking, applyPending, rerankOpen, setRerankOpen, runRerank } = pd;
  const confirmCopy = confirmCopyFor(pending);

  return (
    <div>
      <h1>Profile</h1>
      <p className={subtitle}>
        Same idea as Master topics: <strong>upload → OCR → tags</strong>, then re-rank.
        Flint only invents from tools in your ME text.
      </p>

      {step && (
        <div className={card} style={{ borderColor: "var(--ember, #2fcf7a)" }}>
          <span className="text-ember" style={{ fontSize: 13.5 }}>{step}</span>
        </div>
      )}

      {looksLikeStub && (
        <div className={card} style={{ borderColor: "var(--amber, #ffc24b)" }}>
          <strong className="text-amber">ME looks like a seed stub ({meChars} chars)</strong>
          <div className={textMeta} style={{ marginTop: 4 }}>
            Upload your real PDF below — the demo Ken pack is not your resume and will tank match quality.
          </div>
        </div>
      )}

      <MeResumeCard pd={pd} />
      <MeVersionsCard pd={pd} />
      <UpdateMeCard upd={upd} pd={pd} />
      <MatchTagsCard pd={pd} />
      <CompanyPackCard pd={pd} />
      <AllProfilesCard pd={pd} />
      <MatcherKeywordsCard pd={pd} />

      <ConfirmBox
        open={!!pending && !!confirmCopy}
        title={confirmCopy?.title || ""}
        body={confirmCopy?.body}
        confirmLabel={confirmCopy?.confirmLabel}
        danger={!!confirmCopy?.danger}
        busy={busy || ranking}
        onConfirm={() => void applyPending()}
        onCancel={() => setPending(null)}
      />

      <RerankDialog
        open={rerankOpen}
        onClose={() => setRerankOpen(false)}
        onConfirm={(body) => void runRerank(body)}
        running={ranking}
      />
    </div>
  );
}

import { saveCoachApprovalLog } from "@/app/(private)/admin/actions";
import { APPROVAL_SOURCES, type CoachApprovalLog } from "@/lib/coach-approval-log";

export function CoachApprovalLogForm({ log }: { log: CoachApprovalLog }) {
  return (
    <form action={saveCoachApprovalLog} className="section-card">
      <h4>Approval log (admins only)</h4>
      <p className="meta">
        Hand review record. This is not a background check. Unknown fields stay unknown.
      </p>
      <input type="hidden" name="coachId" value={log.coachId} />
      <p className="meta">
        {log.coachName} · {log.teamName} · {log.county}, {log.state} · {log.email}
      </p>
      <p className="meta">
        Approved {log.approvedAt ? log.approvedAt.toISOString() : "unknown"}
        {log.approvedBy ? ` by ${log.approvedBy}` : " · approved by unknown"}
      </p>
      <fieldset>
        <legend>Sources checked</legend>
        {APPROVAL_SOURCES.map((source) => {
          const checked =
            source.id === "facebook"
              ? log.checkedFacebook
              : source.id === "online"
                ? log.checkedOnline
                : source.id === "teamWebsite"
                  ? log.checkedTeamWebsite
                  : log.checkedGoogle;
          return (
            <label className="check" key={source.id}>
              <input name={source.id} type="checkbox" defaultChecked={checked} />
              <span>{source.label}</span>
            </label>
          );
        })}
      </fieldset>
      <label htmlFor={`links-${log.coachId}`}>Source links</label>
      <textarea id={`links-${log.coachId}`} name="sourceLinks" defaultValue={log.sourceLinks} rows={2} />
      <label htmlFor={`notes-${log.coachId}`}>Result / notes</label>
      <textarea id={`notes-${log.coachId}`} name="resultNotes" defaultValue={log.resultNotes} rows={2} />
      <label htmlFor={`ref-${log.coachId}`}>Reference contacted</label>
      <select id={`ref-${log.coachId}`} name="referenceContacted" defaultValue={log.referenceContacted}>
        <option value="unknown">unknown</option>
        <option value="yes">yes</option>
        <option value="no">no</option>
      </select>
      <label htmlFor={`reply-${log.coachId}`}>Reference reply</label>
      <textarea id={`reply-${log.coachId}`} name="referenceReply" defaultValue={log.referenceReply} rows={2} />
      <label htmlFor={`recheck-${log.coachId}`}>Recheck date</label>
      <input id={`recheck-${log.coachId}`} name="recheckDate" type="date" defaultValue={log.recheckDate ?? ""} />
      <button className="btn navy" type="submit">
        Save approval log
      </button>
    </form>
  );
}

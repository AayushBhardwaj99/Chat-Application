import { UserPlus, X } from "lucide-react";
import toast from "react-hot-toast";

const notice = "incoming-connections";

export function dismissRequest() {
  toast.dismiss(notice);
}

export function notifyRequest(open) {
  toast(
    <span className="cn-toast">
      <UserPlus aria-hidden size={19} />
      <span>
        <strong>New connection request</strong>
        <button onClick={() => { dismissRequest(); open(); }}>View requests</button>
      </span>
      <button aria-label="Dismiss notification" onClick={dismissRequest}><X size={16} /></button>
    </span>,
    { id: notice, duration: 6000, ariaProps: { role: "status", "aria-live": "polite" } },
  );
}

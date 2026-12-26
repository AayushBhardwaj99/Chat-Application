import { CheckCheck, LockKeyhole, MonitorSmartphone, Zap } from "lucide-react";
import sculpture from "./glass-orbit.webp";

function Conversation() {
  return (
    <div className="auth-scene" aria-hidden="true">
      <div className="auth-sculpture">
        <img src={sculpture} width="1672" height="941" alt="" draggable={false} />
        <div className="auth-orbit" />
      </div>
      <div className="auth-message incoming">
        <span className="auth-avatar">S</span>
        <div>
          <div className="flex items-baseline justify-between">
            <strong>Sarah</strong>
            <time dateTime="18:42">6:42 PM</time>
          </div>
          Guess what? I have news. 🎉
        </div>
      </div>
      <div className="auth-message typing">
        <span className="flex gap-1.5"><i /><i /><i /></span>
        <span className="typing-label">Sarah is typing...</span>
      </div>
      <div className="auth-message outgoing">
        Tell me everything. <CheckCheck aria-hidden />
      </div>
    </div>
  );
}

export function AuthHeroPanel() {
  return (
    <section className="auth-hero">
      <div className="auth-eyebrow">MESSAGING, REIMAGINED.</div>
      <h1>
        <span>Good conversations.</span>{" "}
        <span>Great <em>connections.</em></span>
      </h1>
      <p>For the little moments, the big news, and everything in between.</p>
      <Conversation />
      <ul className="auth-features">
        <li><Zap aria-hidden />Real-time chat</li>
        <li><LockKeyhole aria-hidden />Secure sign-in</li>
        <li><MonitorSmartphone aria-hidden />Across your devices</li>
      </ul>
    </section>
  );
}

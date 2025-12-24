import Image from "next/image";

export default function Header() {
  return (
    <header className="topbar">
      <div className="topbarInner">
        <div className="brandLeft">
          <div className="logoWrap" aria-label="NetXperts">
            <Image
              src="/netxperts-logo.png"
              alt="NetXperts"
              width={190}
              height={62}
              priority
            />
          </div>

          <div className="brandTag" aria-label="KTT — Kubernetes TroubleShoot Tutor">
            <span className="brandTagText">KTT — Kubernetes TroubleShoot Tutor</span>
          </div>
        </div>

        <div className="brandRight">
          <span className="badge badgeAccent">On‑call • Teaching • Exam • RCA • Research</span>
        </div>
      </div>
    </header>
  );
}

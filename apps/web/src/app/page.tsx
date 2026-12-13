import Link from "next/link";
import { PublicHeader } from "@/components/auth-shell";
import styles from "@/components/public-shell.module.css";
import { getLocale } from "@/lib/i18n";
import { getIdentityContext } from "@/server/session";

const TOOLS = ["APQP", "AMDEC", "PDS", "MSA", "SPC", "PPAP"];
const NODES = [
  [228, 48],
  [384, 139],
  [384, 319],
  [228, 410],
  [72, 319],
  [72, 139],
] as const;

function ToolChain({ english }: { english: boolean }) {
  return (
    <figure className={styles.chain}>
      <svg viewBox="0 0 456 458" aria-hidden="true" focusable="false">
        <defs>
          <radialGradient id="chain-glow">
            <stop stopColor="#27c7ac" stopOpacity=".26" />
            <stop offset="1" stopColor="#27c7ac" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="chain-stroke" x2="0" y2="1">
            <stop stopColor="#61e4c8" stopOpacity=".88" />
            <stop offset="1" stopColor="#387579" stopOpacity=".4" />
          </linearGradient>
        </defs>
        <circle cx="228" cy="229" r="222" fill="url(#chain-glow)" />
        <g fill="none" stroke="#8ed6c9" strokeOpacity=".19">
          <circle cx="228" cy="229" r="104" />
          <circle cx="228" cy="229" r="137" strokeDasharray="2 7" />
          <circle cx="228" cy="229" r="185" />
          <path d="M228 4v450M4 229h448M70 71l316 316M70 387 386 71" />
        </g>
        <path
          d="M228 48 384 139v180l-156 91-156-91V139Z"
          fill="#102b38"
          fillOpacity=".5"
          stroke="url(#chain-stroke)"
          strokeWidth="1.5"
        />
        <path
          className={styles.signal}
          d="M228 48 384 139v180l-156 91-156-91V139Z"
          fill="none"
          stroke="#75f2d2"
          strokeWidth="2"
          strokeDasharray="54 1029"
        />
        <g fill="none" stroke="#61e4c8" strokeWidth="1.5">
          <path d="m228 169 52 30v60l-52 30-52-30v-60Z" />
          <path d="m176 199 52 30 52-30m-52 30v60m-26-105 52 30v30m-52-30 52-30" />
        </g>
        <circle cx="228" cy="229" r="5" fill="#91f5db" />
        {NODES.map(([x, y], index) => (
          <g key={TOOLS[index]} transform={`translate(${x} ${y})`}>
            <rect x="-47" y="-18" width="94" height="36" rx="7" fill="#0e2532" stroke="#458d8b" />
            <circle cx="-32" cy="0" r="3" fill="#72e7c9" />
            <text
              x="5"
              y="4"
              textAnchor="middle"
              fill="#ecfffa"
              fontSize="12"
              fontWeight="700"
              letterSpacing="1.1"
            >
              {english && index === 1 ? "FMEA" : TOOLS[index]}
            </text>
          </g>
        ))}
      </svg>
    </figure>
  );
}

export default async function IndexPage() {
  const [locale, identity] = await Promise.all([getLocale(), getIdentityContext()]);
  const en = locale === "en";
  const tools = en ? ["APQP", "FMEA", "CP", "MSA", "SPC", "PPAP"] : TOOLS;
  const benefits = en
    ? [
        "Centralized quality data",
        "Continuity across Core Tools",
        "Team collaboration",
        "Traceable decisions",
        "Risk and process control",
      ]
    : [
        "Données qualité centralisées",
        "Continuité entre les Core Tools",
        "Collaboration des équipes",
        "Décisions traçables",
        "Maîtrise des risques et des processus",
      ];
  return (
    <div className={`${styles.shell} ${styles.landing}`}>
      <PublicHeader locale={locale} />
      <main className={styles.landingMain}>
        <div className={styles.hero}>
          <div>
            <p className={styles.toolList}>{tools.join(" · ")}</p>
            <h1>
              {en ? "Six Core Tools," : "Les six Core Tools,"}
              <br />
              <span>{en ? "one chain of trust." : "une seule chaîne de confiance."}</span>
            </h1>
            <p className={styles.heroDescription}>
              {en
                ? "Plan, control and improve product quality on one industrial platform, from design through production."
                : "Planifiez, maîtrisez et améliorez la qualité de vos produits grâce à une plateforme industrielle intégrée, de la conception jusqu’à la production."}
            </p>
            <div className={styles.ctas}>
              <Link className={styles.primary} href={identity ? "/workspace" : "/login"}>
                {identity
                  ? en
                    ? "Open workspace"
                    : "Ouvrir mon espace"
                  : en
                    ? "Sign in"
                    : "Se connecter"}{" "}
                <span aria-hidden="true">↗</span>
              </Link>
              <Link className={styles.secondary} href="/register">
                {en ? "Create a workspace" : "Créer un espace"}
              </Link>
            </div>
          </div>
          <ToolChain english={en} />
        </div>
        <ul className={styles.benefits}>
          {benefits.map((benefit) => (
            <li key={benefit}>
              <span aria-hidden="true" />
              {benefit}
            </li>
          ))}
        </ul>
      </main>
      <footer className={styles.footer}>
        QualiChain <span>·</span>{" "}
        {en ? "From design to production" : "De la conception à la production"}
      </footer>
    </div>
  );
}

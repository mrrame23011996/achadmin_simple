"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/browser";
import ReceptionDesk from "./reception";
import RequestsEscalations from "./requests-escalations";
import EmployeeManagement from "./employee-management";
import FacilityManagement from "./facility-management";
import HospitalMaster from "./hospital-master";
import UserManagement from "./user-management";
import Accounts from "./accounts";
import styles from "./overview.module.css";

type Theme = "night" | "normal";
type IconName =
  | "overview"
  | "reception"
  | "requests"
  | "employees"
  | "facilities"
  | "master"
  | "users"
  | "accounts";
type MainTab =
  | "overview"
  | "reception"
  | "facilities"
  | "escalations"
  | "employees"
  | "master"
  | "user-management"
  | "accounts";

type Metric = {
  label: string;
  category: string;
  value: string;
  detail: string;
  note: string;
  icon: IconName;
};

const metrics: Metric[] = [];

const minuteInMilliseconds = 60_000;

function subscribeToClock(onChange: () => void) {
  const intervalId = window.setInterval(onChange, minuteInMilliseconds);
  return () => window.clearInterval(intervalId);
}

function getCurrentMinute() {
  return Math.floor(Date.now() / minuteInMilliseconds);
}

function getServerMinute() {
  return 0;
}

export function getTimeGreeting(hour: number) {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function Icon({ name }: { name: IconName }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      {name === "overview" && (
        <>
          <rect x="3" y="3" width="8" height="8" rx="2" />
          <rect x="13" y="3" width="8" height="5" rx="1.7" />
          <rect x="13" y="10" width="8" height="11" rx="2" />
          <rect x="3" y="13" width="8" height="8" rx="2" />
          <path d="M6 6h2m8 0h3M6 16h2m8-2h3" />
        </>
      )}
      {name === "reception" && (
        <>
          <path d="M4 5.5h16v13H4z" />
          <path d="M8 5.5V4h8v1.5M8 10h8M8 13.5h5" />
          <circle cx="17.5" cy="16.5" r="2.5" />
          <path d="m16.5 16.5.7.7 1.4-1.5" />
        </>
      )}
      {name === "escalations" && (
        <>
          <path d="M12 3.2 21 19H3L12 3.2Z" />
          <path d="M12 9v4.5m0 2.5h.01" />
          <path d="M17.5 6.5 20 4" />
        </>
      )}
      {name === "employees" && (
        <>
          <circle cx="9" cy="8" r="3" />
          <path d="M3.5 20v-1.3a5.5 5.5 0 0 1 11 0V20h-11Z" />
          <circle cx="17.2" cy="9" r="2.2" />
          <path d="M16.5 14.2a4.5 4.5 0 0 1 4 4.5V20h-3" />
        </>
      )}
      {name === "facilities" && (
        <>
          <path d="M4 21V5.5L12 2l8 3.5V21H4Z" />
          <path d="M9 21v-5h6v5M8 8h1m6 0h1m-8 4h1m6 0h1" />
          <path d="M11 5.5h2" />
        </>
      )}
      {name === "master" && (
        <>
          <path d="M4 7.5 12 3l8 4.5v9L12 21l-8-4.5v-9Z" />
          <path d="M4.5 7.8 12 12l7.5-4.2M12 12v8.5" />
          <path d="M9 8.5h6M9 15.5h6" />
        </>
      )}
      {name === "accounts" && (
        <>
          <path d="M3 7h18v13H3z" />
          <path d="M3 10h18M7 15h4m5 0h1" />
          <path d="M6 7V4h12v3" />
        </>
      )}
      {name === "users" && (
        <>
          <circle cx="9" cy="8" r="3" />
          <circle cx="17" cy="9" r="2.3" />
          <path d="M2.8 20v-1.2a6.2 6.2 0 0 1 12.4 0V20H2.8Z" />
          <path d="M16 14.5a4.7 4.7 0 0 1 5.2 4.6V20h-3" />
          <path d="M18.8 3.5v3m-1.5-1.5h3" />
        </>
      )}
    </svg>
  );
}
function BrandMark() {
  return (
    <span className={styles.brandMark} aria-hidden="true">
      <svg viewBox="0 0 32 32" fill="none">
        <path
          d="M13.2 5.5h5.6v7.7h7.7v5.6h-7.7v7.7h-5.6v-7.7H5.5v-5.6h7.7V5.5Z"
          fill="currentColor"
        />
      </svg>
    </span>
  );
}

function ThemeSwitch({
  theme,
  onChange,
}: {
  theme: Theme;
  onChange: (theme: Theme) => void;
}) {
  return (
    <div className={styles.themeSwitch} role="group" aria-label="Color mode">
      <button
        type="button"
        aria-label="Night mode"
        aria-pressed={theme === "night"}
        onClick={() => onChange("night")}
      >
        <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path d="M16.4 12.2A6.8 6.8 0 0 1 7.8 3.6a6.8 6.8 0 1 0 8.6 8.6Z" />
        </svg>
        <span>Night</span>
      </button>
      <button
        type="button"
        aria-label="Normal mode"
        aria-pressed={theme === "normal"}
        onClick={() => onChange("normal")}
      >
        <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <circle cx="10" cy="10" r="3.2" />
          <path d="M10 2v1.5m0 13V18m8-8h-1.5m-13 0H2m13.7-5.7-1.1 1.1m-9.2 9.2-1.1 1.1m11.4 0-1.1-1.1m-9.2-9.2L4.3 4.3" />
        </svg>
        <span>Normal</span>
      </button>
    </div>
  );
}

export default function OverviewDashboard() {
  const router = useRouter();
  const [theme, setTheme] = useState<Theme>("night");
  const [activeTab, setActiveTab] = useState<MainTab>("overview");
  const [signOutNotice, setSignOutNotice] = useState("");
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [accessReady, setAccessReady] = useState(true);
  const currentMinute = useSyncExternalStore(
    subscribeToClock,
    getCurrentMinute,
    getServerMinute,
  );
  const now =
    currentMinute === 0 ? null : new Date(currentMinute * minuteInMilliseconds);
  const greeting = now ? getTimeGreeting(now.getHours()) : "Welcome back";
  const today = now
    ? new Intl.DateTimeFormat("en", {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
      }).format(now)
    : "Your daily overview";

  useEffect(() => {
    let active = true;
    async function verifyWebAccess() {
      const client = createClient();
      try {
        const { data: authData, error: authError } = await client.auth.getUser();
        if (authError || !authData.user) { router.replace("/"); return; }
        const { data: profile, error } = await client.from("staff_profiles")
          .select("role,is_active,web_access_enabled")
          .eq("user_id", authData.user.id).maybeSingle();
        if (error || !profile || !profile.is_active || (profile.role !== "owner" && !profile.web_access_enabled)) {
          await client.auth.signOut();
          router.replace("/");
          return;
        }
        if (active) setAccessReady(true);
      } catch {
        await client.auth.signOut();
        router.replace("/");
      }
    }
    void verifyWebAccess();
    return () => { active = false; };
  }, [router]);

  if (!accessReady) return <main className={styles.appShell} aria-live="polite">Checking account access…</main>;

  async function handleSignOut() {
    setSignOutNotice("");
    setIsSigningOut(true);
    try {
      const { error } = await createClient().auth.signOut();
      if (error) {
        setSignOutNotice(error.message);
        return;
      }

      router.replace("/");
      router.refresh();
    } catch (error) {
      setSignOutNotice(
        error instanceof Error ? error.message : "Unable to sign out right now.",
      );
    } finally {
      setIsSigningOut(false);
    }
  }

  return (
    <div className={styles.appShell} data-theme={theme}>
      <header className={styles.topBar}>
        <Link className={styles.brand} href="/" aria-label="ACH Admin owner sign-in">
          <BrandMark />
          <span>
            ach<span className={styles.brandAccent}>admin</span>
          </span>
        </Link>

        <nav className={styles.mainTabs} aria-label="Main hospital tabs">
          <button
            className={`${styles.navItem} ${activeTab === "overview" ? styles.activeNavItem : ""}`}
            type="button"
            aria-pressed={activeTab === "overview"}
            onClick={() => setActiveTab("overview")}
          >
            <span className={styles.navIcon}><Icon name="overview" /></span>
            <span>Overview</span>
          </button>
          <button
            className={`${styles.navItem} ${activeTab === "reception" ? styles.activeNavItem : ""}`}
            type="button"
            aria-pressed={activeTab === "reception"}
            onClick={() => setActiveTab("reception")}
          >
            <span className={styles.navIcon}><Icon name="reception" /></span>
            <span>Reception</span>
          </button>
          <button
            className={`${styles.navItem} ${activeTab === "requests" ? styles.activeNavItem : ""}`}
            type="button"
            aria-pressed={activeTab === "escalations"}
            onClick={() => setActiveTab("requests")}
          >
            <span className={styles.navIcon}><Icon name="escalations" /></span>
            <span>Requests &amp; Escalations</span>
          </button>
          <button
            className={`${styles.navItem} ${activeTab === "employees" ? styles.activeNavItem : ""}`}
            type="button"
            aria-pressed={activeTab === "employees"}
            onClick={() => setActiveTab("employees")}
          >
            <span className={styles.navIcon}><Icon name="employees" /></span>
            <span>Employees</span>
          </button>
          <button
            className={`${styles.navItem} ${activeTab === "facilities" ? styles.activeNavItem : ""}`}
            type="button"
            aria-pressed={activeTab === "facilities"}
            onClick={() => setActiveTab("facilities")}
          >
            <span className={styles.navIcon}><Icon name="facilities" /></span>
            <span>Facilities</span>
          </button>
          <button
            className={`${styles.navItem} ${activeTab === "master" ? styles.activeNavItem : ""}`}
            type="button"
            aria-pressed={activeTab === "master"}
            onClick={() => setActiveTab("master")}
          >
            <span className={styles.navIcon}><Icon name="master" /></span>
            <span>Hospital Master</span>
          </button>
          <button
            className={`${styles.navItem} ${activeTab === "accounts" ? styles.activeNavItem : ""}`}
            type="button"
            aria-pressed={activeTab === "accounts"}
            onClick={() => setActiveTab("accounts")}
          >
            <span className={styles.navIcon}><Icon name="accounts" /></span>
            <span>Accounts</span>
          </button>
          <button
            className={`${styles.navItem} ${activeTab === "user-management" ? styles.activeNavItem : ""}`}
            type="button"
            aria-pressed={activeTab === "user-management"}
            onClick={() => setActiveTab("user-management")}
          >
            <span className={styles.navIcon}><Icon name="users" /></span>
            <span>User Management</span>
          </button>
        </nav>

        <div className={styles.topBarActions}>
          <ThemeSwitch theme={theme} onChange={setTheme} />
          <div className={styles.topBarDivider} />
          <div className={styles.ownerIdentity}>
            <span className={styles.ownerAvatar}>O</span>
            <span className={styles.ownerDetails}>
              <strong>Hospital admin</strong>
              <small>Signed in</small>
            </span>
          </div>
          <button
            className={styles.signOutButton}
            type="button"
            disabled={isSigningOut}
            onClick={() => void handleSignOut()}
          >
            {isSigningOut ? "Signing out…" : "Sign out"}
          </button>
        </div>
        {signOutNotice && (
          <p className={styles.signOutNotice} role="status">{signOutNotice}</p>
        )}
      </header>

      <main className={styles.dashboardContent} aria-label={activeTab}>
        <div hidden={activeTab !== "overview"}>
          <section className={styles.welcomePanel} aria-labelledby="welcome-title">
            <div className={styles.welcomeCopy}>
              <span className={styles.welcomeEyebrow}>
                <span className={styles.welcomePulse} />
                YOUR HOSPITAL AT A GLANCE
              </span>
              <h1 id="welcome-title">{greeting}, owner.</h1>
              <p>
                Welcome back. Here&apos;s a clear view of what&apos;s happening
                across your hospital today.
              </p>
              <div className={styles.welcomeMeta}>
                <span className={styles.dateLabel}>
                  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <rect x="2.5" y="4" width="15" height="13" rx="2" />
                    <path d="M6.5 2.5v3m7-3v3M2.5 8h15" />
                  </svg>
                  {today}
                </span>
                
              </div>
            </div>
            <div className={styles.welcomeArt} aria-hidden="true">
              <div className={styles.artHalo} />
              <div className={styles.artCard}>
                <span className={styles.artCross}>+</span>
                <span className={styles.artLine} />
                <span className={styles.artLine} />
                <span className={styles.artLineShort} />
                <span className={styles.artPulse}>
                  <span />
                  Care in sync
                </span>
              </div>
              <span className={styles.artSparkle}>✦</span>
            </div>
          </section>

          <div className={styles.sectionHeading}>
            <div>
              <span className={styles.sectionEyebrow}>THE DAILY PICTURE</span>
              <h2>Today at a glance</h2>
              <p>Four key areas to help you stay one step ahead.</p>
            </div>
            
          </div>

          <section className={styles.metricsGrid} aria-label="Hospital overview metrics">
            {metrics.map((metric) => (
              <article
                className={styles.metricCard}
                key={metric.label}
              >
                <div className={styles.metricTop}>
                  <span className={styles.metricIcon}>
                    <Icon name={metric.icon} />
                  </span>
                  <span className={styles.metricCategory}>{metric.category}</span>
                  <span className={styles.metricSpark} aria-hidden="true">
                    <svg viewBox="0 0 56 24" fill="none">
                      <path d="M1 18.5 10 14l8 3 9-9 9 5 8-8 11 2" />
                    </svg>
                  </span>
                </div>
                <h3>{metric.label}</h3>
                <div className={styles.metricValue}>
                  <strong>{metric.value}</strong>
                  <span>{metric.detail}</span>
                </div>
                <span className={styles.metricRule} />
                <p className={styles.metricNote}>{metric.note}</p>
              </article>
            ))}
          </section>

          <div className={styles.previewNotice} role="note"><span className={styles.noticeIcon} aria-hidden="true">i</span><p><strong>No live overview metrics yet</strong>Overview figures will appear here when the relevant hospital modules are connected to live records.</p></div>
        </div>
        <div hidden={activeTab !== "reception"}>
          <ReceptionDesk />
        </div>
        <div hidden={activeTab !== "facilities"}>
          <FacilityManagement />
        </div>
        <div hidden={activeTab !== "requests"}>
          <RequestsEscalations />
        </div>
        <div hidden={activeTab !== "employees"}>
          <EmployeeManagement />
        </div>
        <div hidden={activeTab !== "master"}>
          <HospitalMaster />
        </div>
        <div hidden={activeTab !== "accounts"}>
          <Accounts />
        </div>
        <div hidden={activeTab !== "user-management"}>
          <UserManagement />
        </div>
      </main>
    </div>
  );
}

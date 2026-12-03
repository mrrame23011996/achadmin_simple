"use client";

import { useState } from "react";
import EmployeeManagement from "./employee-management";
import FacilityManagement from "./facility-management";
import EscalationInbox from "./escalation-inbox";\nimport StaffDeviceApprovals from "./staff-device-approvals";
import styles from "./requests-escalations.module.css";

type RequestSection = "leave" | "overtime" | "supplies" | "issues" | "devices";

const sections: { id: RequestSection; label: string }[] = [
  { id: "leave", label: "Leave Requests" },
  { id: "overtime", label: "Overtime Approval" },
  { id: "supplies", label: "Supply Requests" },
  { id: "issues", label: "Reported Issues" },\n  { id: "devices", label: "Device Approvals" },
];

export default function RequestsEscalations() {
  const [activeSection, setActiveSection] = useState<RequestSection>("leave");

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <span className={styles.eyebrow}>STAFF REQUESTS & HOSPITAL FOLLOW-UP</span>
          <h1>Requests &amp; Escalations</h1>
          <p>Review staff requests and follow up on reported hospital issues in one place.</p>
        </div>
      </header>
      <nav className={styles.tabs} aria-label="Requests and escalations sections">
        {sections.map((section) => (
          <button
            key={section.id}
            type="button"
            aria-pressed={activeSection === section.id}
            className={activeSection === section.id ? styles.activeTab : styles.tab}
            onClick={() => setActiveSection(section.id)}
          >
            {section.label}
          </button>
        ))}
      </nav>
      <section className={styles.panel}>
        {activeSection === "leave" && <EmployeeManagement embeddedSection="leave" />}
        {activeSection === "overtime" && <EmployeeManagement embeddedSection="overtime" />}
        {activeSection === "supplies" && <FacilityManagement embeddedRequests />}
        {activeSection === "issues" && <EscalationInbox />}\n        {activeSection === "devices" && <StaffDeviceApprovals />}
      </section>
    </div>
  );
}

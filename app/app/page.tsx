import type { Metadata } from "next";
import { ArrowDownToLine, Check, Smartphone } from "lucide-react";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "Download the MAAF App",
  description: "Download the MAAF Transport Control Android app directly from the official website.",
  alternates: { canonical: "/app" },
};

export default function AppDownloadPage() {
  return <div className={`public-site ${styles.page}`}>
    <SiteHeader active="app"/>
    <main className={styles.main}>
      <section className={styles.hero}>
        <div className={styles.icon}><Smartphone size={25}/></div>
        <span className={styles.kicker}>MAAF MOBILE APP</span>
        <h1>Take MAAF with you.</h1>
        <p>Open the agent and admin portals from the MAAF app on your Android phone.</p>
        <a className={styles.download} href="/downloads/MAAF.apk" download="MAAF.apk"><ArrowDownToLine size={19}/> Download for Android</a>
        <span className={styles.version}>Android APK · Version 1.2 · 3.9 MB</span>
      </section>
      <section className={styles.install} aria-labelledby="install-heading">
        <h2 id="install-heading">Install the app</h2>
        <ol>
          <li><span><Check size={15}/></span><p><b>Download the APK</b><small>Tap the button above on your Android phone.</small></p></li>
          <li><span><Check size={15}/></span><p><b>Open the downloaded file</b><small>If Android asks, allow your browser to install this app.</small></p></li>
          <li><span><Check size={15}/></span><p><b>Install MAAF</b><small>Open it and sign in to the Agent or Admin portal.</small></p></li>
        </ol>
      </section>
    </main>
    <SiteFooter/>
  </div>;
}

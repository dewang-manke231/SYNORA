/** Reference-style ambient video background used by manager/admin workspaces only. */
export function ManagerDashboardAtmosphere() {
  return <div className="manager-dashboard-atmosphere" aria-hidden="true">
    <video autoPlay muted loop playsInline preload="auto">
      <source src="https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260405_074625_a81f018a-956b-43fb-9aee-4d1508e30e6a.mp4" type="video/mp4" />
    </video>
    <div className="manager-dashboard-atmosphere-vignette" />
    <div className="manager-dashboard-glow manager-dashboard-glow-cyan" />
    <div className="manager-dashboard-glow manager-dashboard-glow-teal" />
  </div>
}

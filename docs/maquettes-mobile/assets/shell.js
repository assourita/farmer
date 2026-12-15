/** Injecte header + sidebar employé si data-shell="employee" sur #phone */
(function () {
  const phone = document.getElementById("phone");
  if (!phone || phone.dataset.shell !== "employee") return;

  const active = phone.dataset.activeNav || "";
  const farm = phone.dataset.farm || "Ferme Assourita";
  const role = phone.dataset.role || "Employé";
  const initials = phone.dataset.initials || "OK";
  const notif = phone.dataset.notif || "0";

  const links = [
    ["EMP-01-accueil.html", "Accueil"],
    ["EMP-02-planning.html", "Mes tâches"],
    ["EMP-06-collecte-oeufs.html", "Collecte œufs"],
    ["EMP-04-signalement.html", "Signalements"],
    ["EMP-08-animaux.html", "Animaux"],
    ["EMP-10-besoin-materiel.html", "Besoin matériel"],
    ["SH-08-notifications.html", "Notifications"],
    ["EMP-11-plus.html", "Sync / Plus"],
    ["SH-09-profil.html", "Profil"],
  ];

  const navHtml = links
    .map(([href, label]) => {
      const cls = href.startsWith(active) ? ' class="active"' : "";
      return `<a${cls} href="${href}">${label}</a>`;
    })
    .join("");

  const header = document.createElement("header");
  header.className = "app-header";
  header.innerHTML = `
    <button type="button" class="icon-btn" data-action="open-menu" aria-label="Menu">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/>
      </svg>
    </button>
    <div class="brand">
      <span class="brand-name">FARM MANAGER</span>
      <span class="brand-sub">${farm} · ${role}</span>
    </div>
    <div class="header-actions">
      <div class="notif-wrap">
        <button type="button" class="icon-btn" data-action="notif" aria-label="Notifications">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>
          </svg>
          ${Number(notif) > 0 ? `<span class="dot">${notif}</span>` : ""}
        </button>
      </div>
      <button type="button" class="icon-btn" data-action="profil" aria-label="Profil">
        <span class="avatar">${initials}</span>
      </button>
    </div>`;

  const backdrop = document.createElement("button");
  backdrop.type = "button";
  backdrop.className = "backdrop";
  backdrop.setAttribute("data-action", "close-menu");
  backdrop.setAttribute("aria-label", "Fermer");

  const sidebar = document.createElement("aside");
  sidebar.className = "sidebar";
  sidebar.setAttribute("aria-label", "Fonctionnalités");
  sidebar.innerHTML = `
    <div class="sidebar-head">
      <strong>Menu employé</strong>
      <small>Fonctionnalités du rôle</small>
    </div>
    <nav>${navHtml}</nav>
    <div class="sidebar-foot">☰ Header → sidebar fonctionnalités</div>`;

  phone.prepend(sidebar);
  phone.prepend(backdrop);
  phone.prepend(header);
})();

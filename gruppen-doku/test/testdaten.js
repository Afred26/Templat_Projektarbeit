/**
 * Testdaten im Format der Directory API.
 *
 * Enthält das Beispiel aus Konzept 2.4 (g.vorstand@ enthält g.finanzen@ und g.it@,
 * Max direkt in g.finanzen@) sowie die Sonderfälle aus Konzept 6, soweit sie beim
 * Import relevant sind: Alias als Mitgliedsadresse, „Alle Nutzer der Domain“,
 * externe Mitglieder, gesperrte Konten, zyklische Verschachtelung, Gruppe außerhalb
 * der Domain als Mitglied.
 */
'use strict';

const D = 'stuv-mannheim.de';

const gruppen = [
  { email: `g.vorstand@${D}`, name: 'Vorstand', description: 'Gesamtvorstand', directMembersCount: '2' },
  { email: `g.finanzen@${D}`, name: 'Finanzen', description: '=SUMME(A1)', directMembersCount: '3', aliases: [`finanzen@${D}`] },
  { email: `g.it@${D}`, name: 'IT', description: '', directMembersCount: '2' },
  { email: `g.alle@${D}`, name: 'Alle', directMembersCount: '1' },
  // Zyklus: g.zyklus-a@ enthält g.zyklus-b@ und umgekehrt
  { email: `g.zyklus-a@${D}`, name: 'Zyklus A', directMembersCount: '1' },
  { email: `G.Zyklus-B@${D}`, name: 'Zyklus B', directMembersCount: '1' }
];

const nutzer = [
  { primaryEmail: `max@${D}`, name: { fullName: 'Max Muster' }, suspended: false, aliases: [`max.muster@${D}`] },
  { primaryEmail: `erika@${D}`, name: { fullName: 'Erika Beispiel' }, suspended: true },
  { primaryEmail: `ida@${D}`, name: { fullName: 'Ida IT' }, suspended: false },
  { primaryEmail: `ohnegruppe@${D}`, name: { fullName: 'Ohne Gruppe' }, suspended: false }
];

const mitglieder = {
  [`g.vorstand@${D}`]: [
    { email: `g.finanzen@${D}`, role: 'MEMBER', type: 'GROUP', status: 'ACTIVE' },
    { email: `g.it@${D}`, role: 'MEMBER', type: 'GROUP', status: 'ACTIVE' }
  ],
  [`g.finanzen@${D}`]: [
    // Max über seinen Alias eingetragen
    { email: `Max.Muster@${D}`, role: 'OWNER', type: 'USER', status: 'ACTIVE' },
    { email: `erika@${D}`, role: 'MEMBER', type: 'USER', status: 'SUSPENDED' },
    { email: 'kassenpruefer@gmail.com', role: 'MEMBER', type: 'USER', status: 'ACTIVE' }
  ],
  [`g.it@${D}`]: [
    { email: `ida@${D}`, role: 'MANAGER', type: 'USER', status: 'ACTIVE' },
    { email: 'extern-gruppe@example.org', role: 'MEMBER', type: 'GROUP', status: 'ACTIVE' }
  ],
  [`g.alle@${D}`]: [
    { id: 'C0abc123', role: 'MEMBER', type: 'CUSTOMER' }
  ],
  [`g.zyklus-a@${D}`]: [
    { email: `g.zyklus-b@${D}`, role: 'MEMBER', type: 'GROUP', status: 'ACTIVE' }
  ],
  [`g.zyklus-b@${D}`]: [
    { email: `g.zyklus-a@${D}`, role: 'MEMBER', type: 'GROUP', status: 'ACTIVE' }
  ]
};

module.exports = { D, gruppen, nutzer, mitglieder };

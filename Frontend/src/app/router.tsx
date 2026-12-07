import { Route, Routes } from 'react-router-dom';
import { AppGate, HomeRedirect } from './AppGate';
import { OpenAsBanner } from '../components/OpenAsBanner';
import { AnalysisDashboard } from '../features/analysis/AnalysisDashboard';
import { AdminOverview, AdminPatients, AdminUsers } from '../features/admin/AdminConsole';
import { LoginPage } from '../features/auth/LoginPage';
import { AboutPage } from '../features/about/AboutPage';
import { OnboardingPage } from '../features/onboarding/OnboardingPage';
import { PatientLayout } from '../features/patient/PatientLayout';
import { PatientHome } from '../features/patient/PatientHome';
import { PlayPage } from '../features/patient/PlayPage';
import { FamilyPage } from '../features/patient/FamilyPage';
import { RemindersPage } from '../features/patient/RemindersPage';
import { SosPage } from '../features/patient/SosPage';
import { PatientSettingsPage } from '../features/patient/SettingsPage';
import { GamePage } from '../features/games/Games';
import { CaregiverFamily, CaregiverReport, CaregiverSchedule, CaregiverSettings } from '../features/caregiver/CaregiverTools';
import { CaregiverLayout } from '../features/caregiver/CaregiverLayout';
import { CaregiverInsights } from '../features/caregiver/CaregiverInsights';
import { CaregiverSensors } from '../features/caregiver/CaregiverSensors';
import { CaregiverAlerts, CaregiverOverview, CaregiverTeam } from '../features/caregiver/CaregiverPages';
import { HealthWorkerLayout, HealthWorkerPatients } from '../features/healthworker/HealthWorkerView';
import { AdminContent, AdminLayout, AdminSystem } from '../features/admin/AdminView';

/** Opt into React Router v7 behaviour now, so the upgrade is a no-op. */
export const ROUTER_FUTURE = { v7_startTransition: true, v7_relativeSplatPath: true } as const;

export const App = () => (
  <Routes>
    <Route path="/login" element={<LoginPage />} />
    {/* Public landing page: the project, the team and a walkthrough ("Open the app" → /login) */}
    <Route path="/" element={<AboutPage />} />
    <Route path="/about" element={<AboutPage />} />
    <Route
      element={
        <>
          <AppGate />
          <OpenAsBanner />
        </>
      }
    >
      {/* Inside the gate: onboarding reads the signed-in user from AppGate (useGateMe). */}
      <Route path="/onboarding" element={<OnboardingPage />} />
      {/* Patient mode: elder-sized, voice-first, high contrast */}
      <Route element={<PatientLayout />}>
        <Route path="/patient" element={<PatientHome />} />
        <Route path="/patient/play" element={<PlayPage />} />
        <Route path="/patient/play/:gameId" element={<GamePage />} />
        <Route path="/patient/family" element={<FamilyPage />} />
        <Route path="/patient/reminders" element={<RemindersPage />} />
        <Route path="/patient/sos" element={<SosPage />} />
        <Route path="/patient/settings" element={<PatientSettingsPage />} />
      </Route>

      {/* Caregiver dashboard */}
      <Route element={<CaregiverLayout />}>
        <Route path="/caregiver" element={<CaregiverOverview />} />
        <Route path="/caregiver/schedule" element={<CaregiverSchedule />} />
        <Route path="/caregiver/family" element={<CaregiverFamily />} />
        <Route path="/caregiver/alerts" element={<CaregiverAlerts />} />
        <Route path="/caregiver/sensors" element={<CaregiverSensors />} />
        <Route path="/caregiver/insights" element={<CaregiverInsights />} />
        <Route path="/caregiver/analysis" element={<AnalysisDashboard back={{ to: '/caregiver/insights', label: 'Care insights' }} />} />
        <Route path="/caregiver/report" element={<CaregiverReport />} />
        <Route path="/caregiver/settings" element={<CaregiverSettings />} />
        <Route path="/caregiver/team" element={<CaregiverTeam />} />
      </Route>

      {/* Health worker view */}
      <Route element={<HealthWorkerLayout />}>
        <Route path="/healthworker" element={<HealthWorkerPatients />} />
        <Route path="/healthworker/analysis/:patientId" element={<AnalysisDashboard back={{ to: '/healthworker', label: 'Patients' }} />} />
      </Route>
      {/* Admin */}
      <Route element={<AdminLayout />}>
        <Route path="/admin" element={<AdminOverview />} />
        <Route path="/admin/patients" element={<AdminPatients />} />
        <Route path="/admin/caregivers" element={<AdminUsers role="CAREGIVER" />} />
        <Route path="/admin/health-workers" element={<AdminUsers role="HEALTH_WORKER" />} />
        <Route path="/admin/admins" element={<AdminUsers role="ADMIN" />} />
        <Route path="/admin/analysis/:patientId" element={<AnalysisDashboard back={{ to: '/admin/patients', label: 'Patients' }} />} />
        <Route path="/admin/content" element={<AdminContent />} />
        <Route path="/admin/system" element={<AdminSystem />} />
      </Route>

      {/* Unknown addresses: signed in → your home screen; signed out → AppGate sends you to /login. */}
      <Route path="*" element={<HomeRedirect />} />
    </Route>
  </Routes>
);

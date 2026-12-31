import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { DashboardPage } from './pages/DashboardPage';
import { MouldRegistryPage } from './pages/MouldRegistryPage';
import { OrdersSchedulePage } from './pages/OrdersSchedulePage';
import { MaterialInventoryPage } from './pages/MaterialInventoryPage';
import { ShiftProductionPage } from './pages/ShiftProductionPage';
import { InspectionReleasePage } from './pages/InspectionReleasePage';
import { DispatchCostingPage } from './pages/DispatchCostingPage';
import { ReportsPage } from './pages/ReportsPage';
import { CommunicationsPage } from './pages/CommunicationsPage';
import { AssistantPage } from './pages/AssistantPage';
import { SettingsPage } from './pages/SettingsPage';

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <AppShell>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/moulds" element={<MouldRegistryPage />} />
          <Route path="/orders" element={<OrdersSchedulePage />} />
          <Route path="/materials" element={<MaterialInventoryPage />} />
          <Route path="/production" element={<ShiftProductionPage />} />
          <Route path="/inspection" element={<InspectionReleasePage />} />
          <Route path="/dispatch" element={<DispatchCostingPage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/communications" element={<CommunicationsPage />} />
          <Route path="/assistant" element={<AssistantPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppShell>
    </BrowserRouter>
  );
};

export default App;

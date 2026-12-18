import React, { useState, useEffect } from 'react';
import {
  Cloud,
  CloudOff,
  FileText,
  Award,
  Briefcase,
  UserCheck,
  History,
  Receipt,
  TrendingUp,
  CreditCard,
  ShieldCheck,
  BookOpen,
  ArrowRight,
  ArrowLeft,
} from 'lucide-react';
import DocumentEditor from './components/DocumentEditor';
import GoogleDrivePage from './components/GoogleDrivePage';
import LoginScreen from './components/LoginScreen';
import { TEMPLATES, getTemplateById, DEFAULT_CUSTOMIZATION } from './data/templates';
import { getCookie, setCookie } from './utils/cookies';
import { getSavedDriveAuth } from './utils/googleDrive';

const ICON_MAP = {
  'internship-offer': FileText,
  'internship-certificate': Award,
  'on-role-offer': Briefcase,
  'relieving-letter': UserCheck,
  'experience-letter': History,
  payslip: Receipt,
  'appraisal-letter': TrendingUp,
  'id-card': CreditCard,
  'flipibook-id-card': CreditCard,
  'rules-and-regulation': ShieldCheck,
  ledger: BookOpen,
};

function loadDocState(templateId) {
  const tpl = getTemplateById(templateId);
  const savedFields = getCookie(`fisto_fields_${templateId}`, null);
  return {
    id: `doc_${templateId}`,
    templateId: tpl.id,
    title: tpl.name,
    fields: savedFields ? { ...tpl.defaultFields, ...savedFields } : { ...tpl.defaultFields },
    blocks: tpl.defaultBlocks.map((b) => ({ ...b })),
    headerText: tpl.headerText,
    footerText: tpl.footerText,
    signatureName: tpl.signatureName,
    signatureTitle: tpl.signatureTitle,
    customization: { ...DEFAULT_CUSTOMIZATION },
  };
}

function parseRoute(pathname) {
  if (pathname === '/drive') {
    return { view: 'drive' };
  }
  const editorMatch = pathname.match(/^\/editor\/([^/]+)\/?$/);
  if (editorMatch && TEMPLATES.some((t) => t.id === editorMatch[1])) {
    return { view: 'editor', templateId: editorMatch[1] };
  }
  return { view: 'select' };
}

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(
    () => sessionStorage.getItem('fisto_authenticated') === 'true'
  );
  const [route, setRoute] = useState(() => parseRoute(window.location.pathname));
  const [docState, setDocState] = useState(() => {
    const initial = parseRoute(window.location.pathname);
    return loadDocState(initial.templateId || TEMPLATES[0].id);
  });
  const [driveAuth, setDriveAuth] = useState(() => getSavedDriveAuth());
  const [clientId, setClientId] = useState(() => getCookie('fisto_gdrive_client_id', ''));

  const navigate = (path, replace = false) => {
    if (window.location.pathname !== path) {
      window.history[replace ? 'replaceState' : 'pushState']({}, '', path);
    }
    const nextRoute = parseRoute(path);
    setRoute(nextRoute);
    if (nextRoute.view === 'editor' && nextRoute.templateId !== docState.templateId) {
      setDocState(loadDocState(nextRoute.templateId));
    }
  };

  useEffect(() => {
    const handlePopState = () => {
      const nextRoute = parseRoute(window.location.pathname);
      setRoute(nextRoute);
      if (nextRoute.view === 'editor') {
        setDocState(loadDocState(nextRoute.templateId));
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Persist fields in cookies whenever they change
  useEffect(() => {
    setCookie(`fisto_fields_${docState.templateId}`, docState.fields, 30);
  }, [docState.templateId, docState.fields]);

  const handleSelectTemplate = (templateId) => {
    setDocState(loadDocState(templateId));
    navigate(`/editor/${templateId}`);
  };

  const handleSaveClientId = (newId) => {
    setClientId(newId);
    setCookie('fisto_gdrive_client_id', newId, 365);
  };

  const isDriveConnected = Boolean(driveAuth && driveAuth.accessToken && !driveAuth.expired);

  if (!isAuthenticated) {
    return (
      <LoginScreen
        onLogin={() => {
          sessionStorage.setItem('fisto_authenticated', 'true');
          setIsAuthenticated(true);
          if (window.location.pathname === '/login') {
            navigate('/', true);
          }
        }}
      />
    );
  }

  if (route.view === 'editor') {
    return (
      <div className="w-screen h-screen overflow-hidden bg-slate-100">
        <DocumentEditor
          docState={docState}
          setDocState={setDocState}
          onBack={() => navigate('/')}
          onSaveDraft={() => setCookie(`fisto_fields_${docState.templateId}`, docState.fields, 30)}
          driveAuth={driveAuth}
          onNavigateDrive={() => navigate('/drive')}
        />
      </div>
    );
  }

  if (route.view === 'drive') {
    return (
      <div className="flex flex-col w-screen h-screen overflow-hidden bg-slate-100">
        <div
          style={{ height: '3.6vw', padding: '0 1.5vw' }}
          className="bg-white border-b border-slate-200 flex items-center justify-between shrink-0"
        >
          <button
            onClick={() => navigate('/')}
            style={{ padding: '0.4vw 0.8vw', gap: '0.4vw', borderRadius: '0.4vw', fontSize: '0.8vw' }}
            className="flex items-center bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold cursor-pointer"
          >
            <ArrowLeft style={{ width: '0.95vw', height: '0.95vw' }} />
            <span>Back</span>
          </button>
          <img src="/fisto-logo.png" alt="FIST-O" style={{ height: '2.2vw' }} className="object-contain" />
        </div>
        <div className="flex-1 overflow-hidden">
          <GoogleDrivePage
            driveAuth={driveAuth}
            setDriveAuth={setDriveAuth}
            clientId={clientId}
            onSaveClientId={handleSaveClientId}
          />
        </div>
      </div>
    );
  }

  // Card-based Document Selection Home
  return (
    <div className="flex flex-col w-screen h-screen overflow-hidden bg-slate-50">
      <header
        style={{ height: '4.2vw', padding: '0 2.5vw' }}
        className="bg-white border-b border-slate-200 flex items-center justify-between shrink-0"
      >
        <img src="/fisto-logo.png" alt="FIST-O TECH PVT LTD" style={{ height: '2.6vw' }} className="object-contain" />
      </header>

      <main style={{ padding: '2.2vw 2.5vw' }} className="flex-1 overflow-y-auto">
        <div style={{ marginBottom: '1.5vw' }}>
          <h1 style={{ fontSize: '1.35vw' }} className="font-bold text-slate-900">
            Select a Document
          </h1>
          <p style={{ fontSize: '0.82vw', marginTop: '0.2vw' }} className="text-slate-500">
            Choose a document card below to edit details, preview, and download or export.
          </p>
        </div>

        <div style={{ gap: '1.2vw' }} className="grid grid-cols-4">
          {TEMPLATES.map((tpl) => {
            const Icon = ICON_MAP[tpl.id] || FileText;
            return (
              <button
                key={tpl.id}
                onClick={() => handleSelectTemplate(tpl.id)}
                style={{ padding: '1.3vw', borderRadius: '0.75vw', gap: '0.9vw' }}
                className="bg-white border border-slate-200 hover:border-lime-500 hover:shadow-md transition-all text-left flex flex-col justify-between cursor-pointer group"
              >
                <div style={{ gap: '0.7vw' }} className="flex flex-col">
                  <div className="flex items-center justify-between">
                    <div
                      style={{
                        width: '2.5vw',
                        height: '2.5vw',
                        borderRadius: '0.55vw',
                        backgroundColor: `${tpl.accentColor}15`,
                        color: tpl.accentColor,
                      }}
                      className="flex items-center justify-center"
                    >
                      <Icon style={{ width: '1.25vw', height: '1.25vw' }} />
                    </div>
                    <span
                      style={{ fontSize: '0.68vw', padding: '0.18vw 0.5vw', borderRadius: '0.3vw' }}
                      className="bg-slate-100 text-slate-600 font-semibold"
                    >
                      {tpl.category}
                    </span>
                  </div>

                  <div>
                    <h2 style={{ fontSize: '0.95vw' }} className="font-bold text-slate-900 group-hover:text-lime-700">
                      {tpl.name}
                    </h2>
                  </div>
                </div>

                <div
                  style={{ fontSize: '0.76vw', gap: '0.3vw' }}
                  className="flex items-center text-slate-700 group-hover:text-lime-700 font-semibold"
                >
                  <span>Open Editor</span>
                  <ArrowRight style={{ width: '0.85vw', height: '0.85vw' }} />
                </div>
              </button>
            );
          })}
        </div>
      </main>
    </div>
  );
}

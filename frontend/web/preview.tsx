import React from 'react';
import { createRoot } from 'react-dom/client';
import { ResumePreviewDownload } from '../features/resumes/ResumePreviewDownload';
import '../entrypoints/popup/style.css';
import '../features/resumes/ResumeVault.css';
import '../entrypoints/resume-preview/style.css';

// Web version of the extension's resume-preview page (same component).
createRoot(document.getElementById('root')!).render(<React.StrictMode><ResumePreviewDownload /></React.StrictMode>);

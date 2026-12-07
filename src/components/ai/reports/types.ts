import type { IAiReport, IAiReportSummary } from '@lib/api';

export interface ReportItemProps {
  report: IAiReportSummary;
  /** Open on mount (just generated) */
  defaultOpen?: boolean;
}

export interface ReportGeneratedProps {
  onGenerated: (report: IAiReport) => void;
}

export interface MarkdownProps {
  text: string;
  streaming?: boolean;
}

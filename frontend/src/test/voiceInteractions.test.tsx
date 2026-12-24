import { useState } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { ListenButton } from '../components/ListenButton';
import { LoanPitchTab } from '../components/LoanPitchTab';
import { SchemesFinderTab } from '../components/SchemesFinderTab';
import { COPY } from '../lib/i18n';
import {
  clearTelemetryEvents,
  configureTelemetry,
  getTelemetryEvents,
  logTelemetry,
} from '../lib/telemetry';
import type { FinancialEvaluation, UnitEconomicsInput } from '../types/api';
import { installMockSpeechEnv, MockSpeechRecognition } from './mockSpeech';

const SAMPLE_INPUTS: UnitEconomicsInput = {
  sector: 'manufacturing',
  area_type: 'rural',
  is_special_category: true,
  capex_inr: 200000,
  monthly_fixed_cost_inr: 15000,
  unit_selling_price_inr: 120,
  unit_variable_cost_inr: 60,
  expected_monthly_units: 600,
  annual_interest_rate_pct: 10.5,
  tenure_months: 60,
};

const SAMPLE_FINANCIALS: FinancialEvaluation = {
  sector: 'manufacturing',
  area_type: 'rural',
  is_special_category: true,
  capex_inr: 200000,
  monthly_fixed_cost_inr: 15000,
  working_capital_3m_inr: 153000,
  total_project_cost_inr: 353000,
  max_pmegp_cap_inr: 5000000,
  eligible_project_cost_inr: 353000,
  excess_funding_required_inr: 0,
  contribution_per_unit_inr: 60,
  gross_margin_pct: 50,
  breakeven_units_monthly: 371,
  expected_monthly_units: 600,
  monthly_revenue_inr: 72000,
  monthly_variable_cost_inr: 36000,
  monthly_operating_profit_inr: 21000,
  own_contribution_pct: 5,
  own_contribution_inr: 17650,
  govt_subsidy_pct: 35,
  govt_subsidy_inr: 123550,
  bank_loan_sanction_inr: 335350,
  effective_principal_post_lockin_inr: 211800,
  lock_in_note: 'Subsidy adjusted after 3-year lock-in.',
  annual_interest_rate_pct: 10.5,
  tenure_months: 60,
  monthly_emi_inr: 7208,
  total_interest_inr: 97130,
  total_repayment_inr: 432480,
  net_monthly_surplus_after_emi_inr: 13792,
  mudra_tier: 'Kishor (₹50,001 – ₹5,00,000)',
  mudra_scheme_code: 'PMMY-KISHOR',
  mudra_note: 'Eligible under Kishor Mudra without collateral.',
  risk_flags: ['Unit economics healthy after EMI.'],
  is_healthy: true,
};

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function defaultHealthAndLedgerMock(extraHandler?: (url: string, init?: RequestInit) => Response | null) {
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    if (extraHandler) {
      const handled = extraHandler(url, init);
      if (handled) return handled;
    }
    if (url.endsWith('/api/health')) {
      return makeJsonResponse({
        status: 'ok',
        llm_configured: true,
        demo_mode: true,
        db_mode: 'postgres',
        scheme_count: 15,
      });
    }
    if (url.endsWith('/api/ledger')) {
      return makeJsonResponse({
        entries: [],
        summary: {
          total_sales_inr: 0,
          total_expenses_inr: 0,
          net_profit_inr: 0,
          entry_count: 0,
        },
        db_mode: 'fallback',
      });
    }
    return makeJsonResponse({}, 404);
  };
}

describe('Multilingual voice interactions, error boundaries, and telemetry', () => {
  let speechEnv: ReturnType<typeof installMockSpeechEnv> | null = null;
  let onlineState = true;

  beforeEach(() => {
    window.localStorage.clear();
    clearTelemetryEvents();
    configureTelemetry({ sendToServer: false });
    speechEnv = installMockSpeechEnv();
    onlineState = true;
    Object.defineProperty(window.navigator, 'onLine', {
      configurable: true,
      get: () => onlineState,
    });
  });

  afterEach(() => {
    speechEnv?.cleanup();
    speechEnv = null;
    vi.restoreAllMocks();
  });

  it('executes full Hindi voice stress-test flow with streaming chunks, PII masking, and Hindi TTS', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(
      defaultHealthAndLedgerMock((url) => {
        if (url.endsWith('/api/advisor/stress-test')) {
          return makeJsonResponse({
            extracted_inputs: SAMPLE_INPUTS,
            assumptions: ['Interest rate assumed at 10.5% p.a. over 60 months.'],
            financials: SAMPLE_FINANCIALS,
            advice_text: 'आपका पापड़ व्यवसाय लाभदायक है और 35% PMEGP सब्सिडी के योग्य है।',
            language: 'hi',
            pii_redacted_counts: {
              aadhaar: 1,
              pan: 0,
              phone: 1,
              gstin: 1,
              upi: 1,
            },
          });
        }
        return null;
      })
    );

    render(<App />);

    const micBtn = screen.getByRole('button', { name: COPY.hi.voice.tapToSpeak });
    await user.click(micBtn);

    const activeRec = MockSpeechRecognition.latest;
    expect(activeRec).toBeDefined();
    expect(activeRec?.started).toBe(true);
    expect(activeRec?.lang).toBe('hi-IN');

    act(() => {
      activeRec?.emitInterimThenFinal(
        ['मैं गाँव', 'मैं गाँव की महिला उद्यमी हूँ'],
        'मैं गाँव की महिला उद्यमी हूँ, GSTIN 27AAPFU0939F1ZV और फोन 9876543210 के साथ पापड़ इकाई'
      );
    });

    const ideaInput = screen.getByPlaceholderText(COPY.hi.advisor.inputPlaceholder);
    expect(ideaInput).toHaveValue(
      'मैं गाँव की महिला उद्यमी हूँ, GSTIN 27AAPFU0939F1ZV और फोन 9876543210 के साथ पापड़ इकाई'
    );

    const analyzeBtn = screen.getByRole('button', { name: COPY.hi.advisor.analyzeBtn });
    await user.click(analyzeBtn);

    await screen.findByText('आपका पापड़ व्यवसाय लाभदायक है और 35% PMEGP सब्सिडी के योग्य है।');
    expect(
      screen.getByText(/PII Redacted \(1 Aadhaar, 1 Phone, 1 GSTIN, 1 UPI\)/)
    ).toBeInTheDocument();

    const stressCall = fetchSpy.mock.calls.find(([url]) =>
      url.toString().endsWith('/api/advisor/stress-test')
    );
    expect(stressCall).toBeDefined();
    const sentPayload = JSON.parse((stressCall?.[1]?.body as string) || '{}');
    expect(sentPayload.language).toBe('hi');
    expect(sentPayload.message).toContain('पापड़ इकाई');

    const listenBtn = screen.getByRole('button', { name: COPY.hi.voice.listen });
    await user.click(listenBtn);

    expect(speechEnv?.synthesis.spokenUtterances).toHaveLength(1);
    const spoken = speechEnv!.synthesis.spokenUtterances[0];
    expect(spoken.lang).toBe('hi-IN');
    expect(spoken.voice?.lang).toBe('hi-IN');
    expect(spoken.text).toContain('35% PMEGP');
    expect(screen.getByRole('button', { name: COPY.hi.voice.stop })).toBeInTheDocument();

    act(() => {
      speechEnv?.synthesis.completeLatest();
    });
    expect(screen.getByRole('button', { name: COPY.hi.voice.listen })).toBeInTheDocument();
  });

  it('executes Tamil voice scheme search across tab navigation and Tamil TTS readout', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      defaultHealthAndLedgerMock((url) => {
        if (url.endsWith('/api/schemes/match')) {
          return makeJsonResponse({
            schemes: [
              {
                scheme_code: 'PMEGP-2025',
                scheme_name: 'PMEGP Margin Money Subsidy',
                category: 'subsidy',
                target_segment: 'Rural & Urban Micro Enterprises',
                max_limit_inr: 5000000,
                summary_en: 'Up to 35% subsidy for rural women entrepreneurs.',
                summary_hi: 'ग्रामीण महिला उद्यमियों के लिए 35% तक सब्सिडी।',
                summary_ta: 'கிராமப்புற பெண் தொழில்முனைவோருக்கு 35% வரை மானியம்.',
                eligibility_rules: {},
                documents_required: ['Aadhaar Card', 'Project Report', 'Udyam Registration'],
                official_portal: 'https://www.kviconline.gov.in/pmegpeportal/',
                score: 0.91,
                score_breakdown: { hybrid_score: 0.91, vector_weight: 0.65 },
              },
            ],
            grounded_answer: 'பெண் தொழில்முனைவோருக்கு PMEGP திட்டத்தில் 35% மானியம் கிடைக்கும்.',
            checklist: ['Aadhaar Card', 'Project Report', 'Udyam Registration'],
            retrieval_mode: 'pgvector',
            pii_redacted_counts: {
              aadhaar: 0,
              pan: 0,
              phone: 0,
              udyam: 1,
            },
          });
        }
        return null;
      })
    );

    render(<App />);

    // Switch language via desktop language switcher
    const langGroups = screen.getAllByRole('group', { name: 'Language switcher' });
    await user.click(within(langGroups[0]).getByRole('button', { name: 'தமிழ்' }));

    // Open Schemes tab via desktop nav
    const desktopNav = screen.getByRole('navigation', { name: 'Primary features' });
    await user.click(within(desktopNav).getByRole('button', { name: COPY.ta.tabs.schemes }));

    const schemesHeading = screen.getByRole('heading', { name: COPY.ta.schemes.title });
    const schemesCard = schemesHeading.closest('section')!;
    const compactMicBtn = within(schemesCard).getByRole('button', {
      name: COPY.ta.voice.tapToSpeak,
    });
    await user.click(compactMicBtn);

    const activeRec = MockSpeechRecognition.latest;
    expect(activeRec?.lang).toBe('ta-IN');

    act(() => {
      activeRec?.emitChunk('பெண் தொழில்முனைவோர் மசாலா அலகு UDYAM-TN-01-0012345', true);
    });

    await screen.findByText('பெண் தொழில்முனைவோருக்கு PMEGP திட்டத்தில் 35% மானியம் கிடைக்கும்.');
    expect(screen.getByText('pgvector')).toBeInTheDocument();
    expect(screen.getByText(/PII Redacted \(1 UDYAM\)/)).toBeInTheDocument();

    const taListenBtn = within(schemesCard.parentElement!).getByRole('button', {
      name: COPY.ta.voice.listen,
    });
    await user.click(taListenBtn);

    const spoken = speechEnv!.synthesis.spokenUtterances[0];
    expect(spoken.lang).toBe('ta-IN');
    expect(spoken.voice?.lang).toBe('ta-IN');
  });

  it('supports English and bilingual TTS in LoanPitchTab and warns when system regional voice is absent', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      defaultHealthAndLedgerMock((url) => {
        if (url.endsWith('/api/pitch/generate')) {
          return makeJsonResponse({
            regional_language: 'hi',
            regional_markdown: '# बैंक ऋण सारांश\nमीना देवी पापड़ इकाई',
            english_markdown: '# Bank Loan Pitch\nMeena Devi Papad Unit breaks even in 5 months.',
            printable_title: 'UdyamSarathi Pitch — Meena Devi',
            pii_redacted_counts: { aadhaar: 0, pan: 0, phone: 0 },
          });
        }
        return null;
      })
    );

    const { unmount } = render(
      <LoanPitchTab
        language="en"
        draft={{
          founderName: 'Meena Devi',
          businessSummary: 'Rural papad unit with 600 monthly packs',
          financials: SAMPLE_FINANCIALS,
          recommendedSchemes: ['PMEGP Margin Money Subsidy'],
        }}
      />
    );

    await user.click(screen.getByRole('button', { name: COPY.en.pitch.generateBtn }));
    await screen.findByText(COPY.en.pitch.englishHeading);

    const listenBtnEn = screen.getByRole('button', { name: COPY.en.voice.listen });
    await user.click(listenBtnEn);
    expect(speechEnv!.synthesis.spokenUtterances[0].lang).toBe('en-IN');

    act(() => {
      speechEnv?.synthesis.completeLatest();
    });

    const listenBtnHi = screen.getByRole('button', { name: COPY.hi.voice.listen });
    await user.click(listenBtnHi);
    expect(speechEnv!.synthesis.spokenUtterances[1].lang).toBe('hi-IN');

    unmount();

    // Simulate missing Tamil voice in browser
    act(() => {
      speechEnv?.synthesis.setVoices([{ lang: 'en-IN', name: 'English Only' }]);
    });

    render(<ListenButton text="வணக்கம்" language="ta" />);
    expect(
      screen.getByText('No Tamil system voice found — browser default used.')
    ).toBeInTheDocument();
  });

  it('surfaces localized speech & TTS failure messages and records telemetry', async () => {
    const user = userEvent.setup();

    // 1. SpeechRecognition not-allowed error in Hindi via App
    vi.spyOn(globalThis, 'fetch').mockImplementation(defaultHealthAndLedgerMock());
    const firstRender = render(<App />);
    await user.click(screen.getByRole('button', { name: COPY.hi.voice.tapToSpeak }));
    act(() => {
      MockSpeechRecognition.latest?.emitError('not-allowed');
    });
    expect(screen.getByText(COPY.hi.voice.permissionDenied)).toBeInTheDocument();
    expect(
      getTelemetryEvents().some(
        (ev) =>
          ev.event_type === 'speech_error' &&
          ev.language === 'hi' &&
          ev.metadata.code === 'not-allowed'
      )
    ).toBe(true);
    firstRender.unmount();

    // 2. SpeechRecognition network error in Tamil SchemesFinderTab
    const secondRender = render(<SchemesFinderTab language="ta" />);
    await user.click(screen.getByRole('button', { name: COPY.ta.voice.tapToSpeak }));
    act(() => {
      MockSpeechRecognition.latest?.emitError('network');
    });
    expect(screen.getByText(COPY.ta.voice.networkError)).toBeInTheDocument();
    expect(
      getTelemetryEvents().some(
        (ev) =>
          ev.event_type === 'speech_error' &&
          ev.language === 'ta' &&
          ev.metadata.code === 'network'
      )
    ).toBe(true);
    secondRender.unmount();

    // 3. SpeechSynthesis failure
    const thirdRender = render(<ListenButton text="Bank pitch audio test" language="en" />);
    await user.click(screen.getByRole('button', { name: COPY.en.voice.listen }));
    act(() => {
      speechEnv?.synthesis.failLatest('synthesis-failed');
    });
    expect(screen.getByText(COPY.en.voice.ttsFailed)).toBeInTheDocument();
    expect(
      getTelemetryEvents().some(
        (ev) => ev.event_type === 'tts_error' && ev.metadata.code === 'synthesis-failed'
      )
    ).toBe(true);
    thirdRender.unmount();

    // 4. Unsupported SpeechRecognition fallback
    speechEnv?.cleanup();
    render(<SchemesFinderTab language="en" />);
    expect(screen.getByText(COPY.en.voice.unsupported)).toBeInTheDocument();
  });

  it('logs network dropouts with scrubbed PII and recovers via ErrorBoundary retry', async () => {
    const user = userEvent.setup();

    // PII scrubbing check in telemetry logger
    const scrubbed = logTelemetry({
      event_type: 'api_error',
      scope: '/api/advisor/stress-test',
      language: 'en',
      message:
        'Timeout for Aadhaar 1234 5678 9012 GSTIN 27AAPFU0939F1ZV UPI founder@okaxis phone 9876543210 email owner@shop.in',
      metadata: {
        udyam: 'UDYAM-MH-01-0001234',
        ifsc: 'SBIN0001234',
      },
    });
    expect(scrubbed.message).not.toContain('1234 5678 9012');
    expect(scrubbed.message).not.toContain('27AAPFU0939F1ZV');
    expect(scrubbed.message).not.toContain('founder@okaxis');
    expect(scrubbed.message).not.toContain('9876543210');
    expect(scrubbed.message).not.toContain('owner@shop.in');
    expect(scrubbed.metadata.udyam).toBe('[REDACTED_UDYAM]');
    expect(scrubbed.metadata.ifsc).toBe('[REDACTED_IFSC]');

    // Network dropout & online recovery banner in App
    vi.spyOn(globalThis, 'fetch').mockImplementation(defaultHealthAndLedgerMock());
    render(<App />);

    act(() => {
      onlineState = false;
      fireEvent(window, new Event('offline'));
    });

    await screen.findByText(COPY.hi.network.offlineBanner);
    expect(screen.getByRole('button', { name: COPY.hi.network.retryBtn })).toBeInTheDocument();
    expect(getTelemetryEvents().some((ev) => ev.event_type === 'network_dropout')).toBe(true);

    act(() => {
      onlineState = true;
      fireEvent(window, new Event('online'));
    });

    await waitFor(() => {
      expect(screen.queryByText(COPY.hi.network.offlineBanner)).not.toBeInTheDocument();
    });
    expect(getTelemetryEvents().some((ev) => ev.event_type === 'network_restored')).toBe(true);

    // ErrorBoundary catch + recovery
    const consoleErrSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    let shouldThrow = true;

    function BombWidget() {
      if (shouldThrow) {
        throw new Error('Simulated crash for phone 9876543210');
      }
      return <div>Recovered safely</div>;
    }

    function Wrapper() {
      const [, setResetCount] = useState(0);
      return (
        <ErrorBoundary
          language="hi"
          scope="tab-advisor"
          onReset={() => setResetCount((c) => c + 1)}
        >
          <BombWidget />
        </ErrorBoundary>
      );
    }

    render(<Wrapper />);
    expect(screen.getByText(COPY.hi.errorBoundary.title)).toBeInTheDocument();
    expect(
      getTelemetryEvents().some(
        (ev) =>
          ev.event_type === 'react_error_boundary' &&
          ev.scope === 'tab-advisor' &&
          !ev.message.includes('9876543210')
      )
    ).toBe(true);

    shouldThrow = false;
    await user.click(screen.getByRole('button', { name: COPY.hi.errorBoundary.retryBtn }));
    expect(screen.getByText('Recovered safely')).toBeInTheDocument();
    consoleErrSpy.mockRestore();
  });
});

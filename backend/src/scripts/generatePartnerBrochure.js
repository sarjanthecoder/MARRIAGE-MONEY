import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import PDFDocument from 'pdfkit';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OUTPUT_PDF = path.resolve(__dirname, '../../../MandapamPro_Partner_Brochure_Tamil_English.pdf');

function getIndicFont() {
  const winFont = 'C:\\Windows\\Fonts\\Nirmala.ttc';
  return fs.existsSync(winFont) ? winFont : null;
}

function drawRoundedBox(doc, x, y, w, h, r, fill, stroke = null, lineWidth = 1) {
  doc.save();
  doc.roundedRect(x, y, w, h, r);
  if (fill && stroke) {
    doc.lineWidth(lineWidth).fillAndStroke(fill, stroke);
  } else if (fill) {
    doc.fill(fill);
  } else if (stroke) {
    doc.lineWidth(lineWidth).stroke(stroke);
  }
  doc.restore();
}

async function generatePdf() {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 28, bottom: 28, left: 36, right: 36 },
      bufferPages: true,
      info: {
        Title: 'MandapamPro — Partner Collaboration, Pricing & Business Blueprint',
        Author: 'Innovation Hacks',
      },
    });

    const stream = fs.createWriteStream(OUTPUT_PDF);
    doc.pipe(stream);
    stream.on('finish', () => resolve(OUTPUT_PDF));
    stream.on('error', reject);

    const fontPath = getIndicFont();
    let regular = 'Helvetica';
    let bold = 'Helvetica-Bold';

    if (fontPath) {
      doc.registerFont('IndicRegular', fontPath, 'NirmalaUI');
      doc.registerFont('IndicBold', fontPath, 'NirmalaUI-Bold');
      regular = 'IndicRegular';
      bold = 'IndicBold';
    }

    const PW = doc.page.width - 72; // 523.28pt
    const X = 36;

    // =========================================================================
    // PAGE 1: MANDAPAM OWNER COLLABORATION & PRICING BROCHURE (TAMIL + ENGLISH)
    // =========================================================================
    drawRoundedBox(doc, X, 26, PW, 114, 12, '#79091D');
    doc.rect(X, 134, PW, 6).fill('#F4B942');

    doc.fillColor('#F4B942').font(bold).fontSize(9.5).text(
      'MANDAPAMPRO®  •  TRADITION MEETS TECHNOLOGY  •  BY INNOVATION HACKS',
      X + 18,
      38,
      { width: PW - 36, lineBreak: false }
    );
    doc.fillColor('#FFFFFF').font(bold).fontSize(21).text(
      'Mandapam Partner Collaboration Sheet',
      X + 18,
      54,
      { width: PW - 36, lineBreak: false }
    );
    doc.fillColor('#FFF0C7').font(regular).fontSize(10.5).text(
      'மண்டபம் உரிமையாளர்களுக்கான டிஜிட்டல் மொய் & உடனடி ரசீது கூட்டாண்மை',
      X + 18,
      86,
      { width: PW - 36, lineBreak: false }
    );
    doc.fillColor('#FDE68A').font(regular).fontSize(8.8).text(
      'Zero Thermal Printer Needed  •  Auto HD Invoice Photo (PNG)  •  WhatsApp Share  •  Tamil & English A4 Moi Book',
      X + 18,
      110,
      { width: PW - 36, lineBreak: false }
    );

    // Section 1: 4 Value Pillars (2x2 Grid)
    let y = 156;
    doc.fillColor('#650019').font(bold).fontSize(11.5).text(
      'Why Marriage Halls Partner With Us  /  மண்டபங்களுக்கு கிடைக்கும் நன்மைகள்',
      X,
      y,
      { width: PW, lineBreak: false }
    );
    y += 22;

    const features = [
      {
        title: '1. Zero Printer Cost (பிரிண்டர் இல்லை)',
        desc: 'Every cash, UPI, or gift entry auto-saves an HD Royal PNG Invoice Photo ready to send to guests on WhatsApp in 1 click.',
        bg: '#FDECE8',
        border: '#F5C2B8',
      },
      {
        title: '2. Instant Tamil & English A4 Moi Book',
        desc: 'No handwritten notebook errors! Hand over a neat, zero-mistake Tamil/English A4 PDF & Excel ledger right after the wedding.',
        bg: '#FDF4E3',
        border: '#EED49B',
      },
      {
        title: '3. Cash, UPI, Gifts & Seer Varisai',
        desc: 'Track Cash, Direct UPI, Silk Sarees, Gold, Vessels & Sponsored Expenses cleanly and separately with 100% accurate totals.',
        bg: '#F0EEFC',
        border: '#CFC7F5',
      },
      {
        title: '4. Offline-Ready & Strict Privacy',
        desc: 'Works smoothly even with weak mobile signal inside halls. Each Mandapam gets a private, isolated account with zero data sharing.',
        bg: '#E7F6EC',
        border: '#B4E3C3',
      },
    ];

    const boxW = (PW - 14) / 2;
    const boxH = 76;
    features.forEach((f, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const bx = X + col * (boxW + 14);
      const by = y + row * (boxH + 10);
      drawRoundedBox(doc, bx, by, boxW, boxH, 10, f.bg, f.border, 1);
      doc.fillColor('#650019').font(bold).fontSize(9.5).text(f.title, bx + 12, by + 10, { width: boxW - 24, lineBreak: false });
      doc.fillColor('#3B312E').font(regular).fontSize(8.5).text(f.desc, bx + 12, by + 27, { width: boxW - 24, lineGap: 1.5 });
    });

    y += boxH * 2 + 24;

    // Win-Win Revenue Collaboration Banner
    drawRoundedBox(doc, X, y, PW, 112, 12, '#FFF9EF', '#D4A437', 1.6);
    doc.rect(X, y, 8, 112).fill('#800020');

    doc.fillColor('#800020').font(bold).fontSize(11).text(
      'Win-Win Partner Collaboration  /  மண்டபம் உரிமையாளர் கூடுதல் வருமானம்',
      X + 20,
      y + 11,
      { width: PW - 30, lineBreak: false }
    );
    doc.fillColor('#241B1B').font(regular).fontSize(9).text(
      'Bundle "Digital Moi + Instant Photo Invoice + Tamil A4 Moi Book" as a modern facility with every hall booking:',
      X + 20,
      y + 30,
      { width: PW - 34, lineBreak: false }
    );

    const stepW = (PW - 54) / 3;
    const collabSteps = [
      { label: 'Mandapam Charges Family', val: '₹1,500 – ₹2,500', sub: 'Bundled with hall booking' },
      { label: 'Mandapam Pays Us', val: '₹500 / Event', sub: 'Or ₹2,999/mo unlimited' },
      { label: 'Mandapam Net Extra Profit', val: '₹1,000 – ₹2,000', sub: 'Per wedding — zero hardware!' },
    ];
    collabSteps.forEach((s, i) => {
      const sx = X + 20 + i * (stepW + 8);
      const sy = y + 50;
      drawRoundedBox(doc, sx, sy, stepW, 50, 8, i === 2 ? '#E7F6EC' : '#FFFFFF', i === 2 ? '#15803D' : '#E8DED1', 1);
      doc.fillColor('#746A65').font(bold).fontSize(7.6).text(s.label, sx + 8, sy + 6, { width: stepW - 16, lineBreak: false });
      doc.fillColor(i === 2 ? '#15803D' : '#650019').font(bold).fontSize(12).text(s.val, sx + 8, sy + 18, { width: stepW - 16, lineBreak: false });
      doc.fillColor('#554C47').font(regular).fontSize(7.5).text(s.sub, sx + 8, sy + 36, { width: stepW - 16, lineBreak: false });
    });

    y += 128;

    // Partner Pricing Plans Table
    doc.fillColor('#650019').font(bold).fontSize(11.5).text(
      'Simple Transparent Pricing Plans  /  கட்டண விவரம்',
      X,
      y,
      { width: PW, lineBreak: false }
    );
    y += 20;

    doc.rect(X, y, PW, 24).fill('#800020');
    doc.fillColor('#FFFFFF').font(bold).fontSize(8.8);
    doc.text('Plan Name', X + 10, y + 7, { width: 145, lineBreak: false });
    doc.text('Price', X + 158, y + 7, { width: 92, lineBreak: false });
    doc.text('Includes', X + 252, y + 7, { width: 262, lineBreak: false });
    y += 24;

    const plans = [
      ['Basic Event Plan', '₹300 / event', 'Cash + Gifts Entry, Auto PNG Invoice Photo, Tamil & English A4 PDF'],
      ['Standard Plan (Popular)', '₹500 / event', 'Everything in Basic + Event Website QR, UPI Tracking & Excel Workbook'],
      ['Monthly Unlimited (Best)', '₹2,999 / month', 'Unlimited events/month, Multi-hall, Staff logins & Priority Support'],
      ['Done-For-You Counter', '₹3,500 / wedding', 'Our trained operator manages the complete wedding Moi desk end-to-end'],
      ['Optional UPI Route Fee', '0% – 1% (Opt-in)', 'Only when Razorpay Route automated family bank payouts are enabled'],
    ];

    plans.forEach((p, idx) => {
      const rowBg = idx % 2 === 0 ? '#FFFFFF' : '#FAF7F2';
      doc.rect(X, y, PW, 30).fill(rowBg);
      doc.moveTo(X, y + 30).lineTo(X + PW, y + 30).strokeColor('#E8DED1').lineWidth(0.6).stroke();
      doc.fillColor('#650019').font(bold).fontSize(8.8).text(p[0], X + 10, y + 9, { width: 145, lineBreak: false });
      doc.fillColor('#15803D').font(bold).fontSize(9.2).text(p[1], X + 158, y + 9, { width: 92, lineBreak: false });
      doc.fillColor('#241B1B').font(regular).fontSize(8.3).text(p[2], X + 252, y + 7, { width: 262 });
      y += 30;
    });

    y += 16;

    // Free Trial Offer Callout Box
    drawRoundedBox(doc, X, y, PW, 68, 12, '#79091D');
    doc.fillColor('#F4B942').font(bold).fontSize(11).text(
      'FREE 1-WEDDING LIVE TRIAL OFFER  •  முதல் நிகழ்ச்சி முற்றிலும் இலவசம்!',
      X + 18,
      y + 11,
      { width: PW - 36, lineBreak: false }
    );
    doc.fillColor('#FFFFFF').font(regular).fontSize(9).text(
      'Try MandapamPro completely FREE for your next upcoming wedding function. Pay only if the wedding family and your management love the instant Tamil invoice photos and A4 Moi book!',
      X + 18,
      y + 30,
      { width: PW - 36 }
    );

    // Contact Strip at bottom of Page 1
    const footY = 758;
    doc.moveTo(X, footY).lineTo(X + PW, footY).strokeColor('#D4A437').lineWidth(1).stroke();
    doc.fillColor('#650019').font(bold).fontSize(9.2).text('Innovation Hacks — MandapamPro®', X, footY + 7, { lineBreak: false });
    doc.fillColor('#554C47').font(regular).fontSize(8.8).text(
      'Contact: +91 ___________________   |   Email: ___________________________   |   Web: mandapampro.in',
      X,
      footY + 22,
      { lineBreak: false }
    );

    // =========================================================================
    // PAGE 2: SYSTEM ARCHITECTURE, COMMISSION FLOW, PROFIT MODEL & AGREEMENT
    // =========================================================================
    doc.addPage();

    drawRoundedBox(doc, X, 26, PW, 54, 10, '#79091D');
    doc.rect(X, 76, PW, 4).fill('#F4B942');
    doc.fillColor('#FFFFFF').font(bold).fontSize(13.5).text(
      'MandapamPro — Architecture, Commission Flow & Profit Blueprint',
      X + 16,
      36,
      { width: PW - 32, lineBreak: false }
    );
    doc.fillColor('#FFF0C7').font(regular).fontSize(8.8).text(
      'Multi-Tenant SaaS Design  •  Zero Money-Mixing Compliance  •  Scalable Monthly Profit Model',
      X + 16,
      56,
      { width: PW - 32, lineBreak: false }
    );

    // 1. Clean Visual Architecture Flow Diagram
    y = 96;
    doc.fillColor('#650019').font(bold).fontSize(11.5).text('1. Platform & Money-Flow Architecture (Zero Legal / Tax Risk)', X, y, { lineBreak: false });
    y += 18;

    drawRoundedBox(doc, X, y, PW, 150, 10, '#FAF7F2', '#E8DED1', 1);

    drawRoundedBox(doc, X + 145, y + 10, 234, 30, 8, '#800020');
    doc.fillColor('#FFFFFF').font(bold).fontSize(8.8).text('Innovation Hacks Super Admin (1 Cloud Firestore)', X + 150, y + 19, { width: 224, align: 'center', lineBreak: false });

    doc.strokeColor('#800020').lineWidth(1.2);
    doc.moveTo(X + 262, y + 40).lineTo(X + 262, y + 54).stroke();
    doc.moveTo(X + 89, y + 54).lineTo(X + 435, y + 54).stroke();
    [89, 262, 435].forEach((cx) => {
      doc.moveTo(X + cx, y + 54).lineTo(X + cx, y + 64).stroke();
    });

    const archNodes = [
      {
        x: X + 14,
        title: 'Cash & Gifts Counter',
        body: 'Host family keeps 100% cash directly. Auto HD PNG Photo saved + Tamil A4 PDF.',
        bg: '#E7F6EC',
        border: '#15803D',
      },
      {
        x: X + 187,
        title: 'Online UPI (Razorpay Route)',
        body: 'Server-verified UPI transfers straight to Host Verified Bank Account (T+1 target).',
        bg: '#EAF3FB',
        border: '#0369A1',
      },
      {
        x: X + 360,
        title: 'Your Software Revenue',
        body: '₹500/event or ₹2,999/mo fee invoiced separately to Innovation Hacks account.',
        bg: '#FFF0C7',
        border: '#D4A437',
      },
    ];
    archNodes.forEach((n) => {
      drawRoundedBox(doc, n.x, y + 64, 150, 74, 8, n.bg, n.border, 1.2);
      doc.fillColor('#241B1B').font(bold).fontSize(8.6).text(n.title, n.x + 10, y + 72, { width: 130, lineBreak: false });
      doc.fillColor('#3B312E').font(regular).fontSize(8).text(n.body, n.x + 10, y + 88, { width: 130, lineGap: 1.8 });
    });

    y += 166;

    // 2. Commission & Fee Mechanics Box
    doc.fillColor('#650019').font(bold).fontSize(11.5).text('2. How Fixed Fee vs Optional 1% UPI Commission Works', X, y, { lineBreak: false });
    y += 18;

    drawRoundedBox(doc, X, y, PW, 96, 10, '#FFF9EF', '#E8DED1', 1);
    doc.fillColor('#800020').font(bold).fontSize(9.2).text('A. Fixed Fee Model (Recommended for Phase 1 — Instant Acceptance):', X + 12, y + 10, { lineBreak: false });
    doc.fillColor('#241B1B').font(regular).fontSize(8.5).text(
      'Host families hate losing a % of wedding Moi. Charging a flat ₹500/event or ₹2,999/month subscription ensures the host family gets 100% of every rupee collected, while Mandapam owners earn ₹1,000–₹2,000 extra margin per booking.',
      X + 12,
      y + 24,
      { width: PW - 24, lineGap: 1.5 }
    );
    doc.fillColor('#800020').font(bold).fontSize(9.2).text('B. Optional 1% Online UPI Commission (Phase 2 — Via Approved Razorpay Route):', X + 12, y + 56, { lineBreak: false });
    doc.fillColor('#241B1B').font(regular).fontSize(8.5).text(
      'Example on ₹5,00,000 verified UPI Moi: Optional 1% platform fee = ₹5,000 (+18% GST ₹900) => Net ₹4,94,100 settled directly to Host Bank via Razorpay Route. Cash & gift estimates are NEVER included in online fee deductions.',
      X + 12,
      y + 70,
      { width: PW - 24, lineGap: 1.5 }
    );

    y += 112;

    // 3. Monthly Profit Projections Table
    doc.fillColor('#650019').font(bold).fontSize(11.5).text('3. Realistic Monthly Profit Projection (Zero Printer Hardware Cost)', X, y, { lineBreak: false });
    y += 18;

    doc.rect(X, y, PW, 22).fill('#800020');
    doc.fillColor('#FFFFFF').font(bold).fontSize(8.5);
    doc.text('Growth Stage', X + 8, y + 6, { width: 120, lineBreak: false });
    doc.text('Active Clients', X + 130, y + 6, { width: 135, lineBreak: false });
    doc.text('Gross Revenue', X + 268, y + 6, { width: 82, align: 'right', lineBreak: false });
    doc.text('Cloud + Ops', X + 354, y + 6, { width: 76, align: 'right', lineBreak: false });
    doc.text('Net Profit / Mo', X + 434, y + 6, { width: 82, align: 'right', lineBreak: false });
    y += 22;

    const profitRows = [
      ['Month 1 (Solo Start)', '4 Done-For-You + 3 Halls', '₹23,000', '₹2,500', '₹20,500'],
      ['Month 3–4 (1 City)', '15 Mandapams @ ₹2,999/mo', '₹44,985', '₹4,000', '₹40,985'],
      ['Month 6–9 (3 Districts)', '50 Mandapams (avg ₹3,500)', '₹1,75,000', '₹25,000', '₹1,50,000'],
      ['Year 2 (Statewide)', '200 Mandapams (avg ₹3,500)', '₹7,00,000', '₹1,50,000', '₹5,50,000'],
    ];

    profitRows.forEach((r, idx) => {
      doc.rect(X, y, PW, 24).fill(idx % 2 === 0 ? '#FFFFFF' : '#FAF7F2');
      doc.moveTo(X, y + 24).lineTo(X + PW, y + 24).strokeColor('#E8DED1').lineWidth(0.5).stroke();
      doc.fillColor('#241B1B').font(bold).fontSize(8.5).text(r[0], X + 8, y + 7, { width: 120, lineBreak: false });
      doc.fillColor('#554C47').font(regular).fontSize(8.3).text(r[1], X + 130, y + 7, { width: 135, lineBreak: false });
      doc.fillColor('#241B1B').font(regular).fontSize(8.5).text(r[2], X + 268, y + 7, { width: 82, align: 'right', lineBreak: false });
      doc.fillColor('#746A65').font(regular).fontSize(8.5).text(r[3], X + 354, y + 7, { width: 76, align: 'right', lineBreak: false });
      doc.fillColor('#15803D').font(bold).fontSize(9).text(r[4], X + 434, y + 7, { width: 82, align: 'right', lineBreak: false });
      y += 24;
    });

    y += 18;

    // 4. Simple 4-Point Partner Onboarding Agreement & Signature Block
    doc.fillColor('#650019').font(bold).fontSize(11.5).text('4. Mandapam Partner Collaboration Confirmation (4 Simple Terms)', X, y, { lineBreak: false });
    y += 18;

    drawRoundedBox(doc, X, y, PW, 176, 10, '#FFFFFF', '#D4A437', 1.2);
    const terms = [
      '1. Billing & Plan: Mandapam selects either ₹500/event (settled weekly) or ₹2,999/month prepaid unlimited access after 1 free trial wedding.',
      '2. 100% Host Ownership: All guest cash & UPI Moi belongs strictly to the wedding host family. Innovation Hacks never holds guest Moi cash.',
      '3. Mandapam Resale Margin: Mandapam is free to bundle Digital Moi & Instant Photo Invoices to families at ₹1,500–₹2,500 and keep the profit.',
      '4. Multi-Tenant Privacy: Every Mandapam receives an isolated login; event records and family Moi ledgers are never shared with third parties.',
    ];
    let ty = y + 12;
    doc.fillColor('#241B1B').font(regular).fontSize(8.6);
    terms.forEach((t) => {
      doc.text(t, X + 14, ty, { width: PW - 28, lineGap: 1.5 });
      ty += 28;
    });

    const sigY = y + 144;
    doc.strokeColor('#746A65').lineWidth(0.8);
    doc.moveTo(X + 20, sigY).lineTo(X + 225, sigY).stroke();
    doc.moveTo(X + 295, sigY).lineTo(X + PW - 20, sigY).stroke();

    doc.fillColor('#650019').font(bold).fontSize(8.5).text('Mandapam Owner Signature & Hall Seal', X + 20, sigY + 6, { width: 205, align: 'center', lineBreak: false });
    doc.fillColor('#650019').font(bold).fontSize(8.5).text('Innovation Hacks (MandapamPro) Representative', X + 295, sigY + 6, { width: 208, align: 'center', lineBreak: false });

    // Clean footer inside bottom margin (temporarily zero bottom margin so PDFKit never spawns extra pages!)
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      const prevBottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      doc.fillColor('#746A65').font(regular).fontSize(7.8).text(
        `MandapamPro® Partner Kit (Innovation Hacks)  •  Page ${i + 1} of ${range.count}`,
        X,
        doc.page.height - 26,
        { width: PW, align: 'right', lineBreak: false }
      );
      doc.page.margins.bottom = prevBottom;
    }

    doc.end();
  });
}

generatePdf()
  .then((out) => console.log(`[PDF Generated] ${out} (${fs.statSync(out).size} bytes)`))
  .catch((err) => {
    console.error('[PDF Failed]', err);
    process.exit(1);
  });

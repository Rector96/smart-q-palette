import { getFirstName } from "@/lib/referral";
import logoImg from "@/assets/logo.webp";

export type ShareApp = "whatsapp" | "instagram" | "tiktok" | "share";

export interface ResultShareCardData {
  firstName: string;
  displayName?: string;
  examLabel?: string;
  examYear?: number | null;
  scorePercentage?: number;
  completedAt?: string | null;
  score: number;
  totalQuestions: number;
  subject: string;
  rankPosition: number | null;
  participantCount: number | null;
  bestScoreThisWeek: number | null;
  referralCode: string;
  siteHost: string;
  layout?: "portrait" | "landscape";
}

export function buildResultShareUrl(
  origin: string,
  token: string,
  referralCode: string,
  app: ShareApp,
): string {
  const url = new URL(`/share/${encodeURIComponent(token)}`, origin);
  url.searchParams.set("ref", referralCode);
  url.searchParams.set("utm_source", app);
  url.searchParams.set("utm_medium", "share_card");
  return url.toString();
}

export async function drawResultShareCard(canvas: HTMLCanvasElement, data: ResultShareCardData): Promise<void> {
  if (data.layout === "landscape") {
    await drawLandscapeResultShareCard(canvas, data);
    return;
  }

  const width = 1080;
  const height = 1920;
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser cannot create a share card image.");

  const background = context.createLinearGradient(0, 0, width, height);
  background.addColorStop(0, "#102e83");
  background.addColorStop(0.52, "#1754cf");
  background.addColorStop(1, "#2575e8");
  context.fillStyle = background;
  context.fillRect(0, 0, width, height);

  context.globalAlpha = 0.1;
  context.fillStyle = "#ffffff";
  context.beginPath();
  context.arc(950, 210, 330, 0, Math.PI * 2);
  context.fill();
  context.beginPath();
  context.arc(80, 1460, 360, 0, Math.PI * 2);
  context.fill();
  context.globalAlpha = 1;

  await drawBrandLogo(context, 84, 82, 54);
  context.fillStyle = "#ffffff";
  context.font = "700 62px system-ui, -apple-system, Segoe UI, sans-serif";
  context.fillText("RockCBT", 150, 150);
  context.fillStyle = "rgba(255,255,255,.76)";
  context.font = "700 27px system-ui, -apple-system, Segoe UI, sans-serif";
  context.fillText("QUIZ CHALLENGE", 86, 220);

  context.fillStyle = "#ffffff";
  const displayName = data.displayName || getFirstName(data.firstName);
  let nameFontSize = 47;
  context.font = `600 ${nameFontSize}px system-ui, -apple-system, Segoe UI, sans-serif`;
  while (context.measureText(`${displayName} scored`).width > 900 && nameFontSize > 30) {
    nameFontSize -= 1;
    context.font = `600 ${nameFontSize}px system-ui, -apple-system, Segoe UI, sans-serif`;
  }
  context.fillText(`${displayName} scored`, 86, 440);

  context.font = "800 190px system-ui, -apple-system, Segoe UI, sans-serif";
  const scoreText = `${data.score}/${data.totalQuestions}`;
  let scoreFontSize = 190;
  while (context.measureText(scoreText).width > 900 && scoreFontSize > 96) {
    scoreFontSize -= 6;
    context.font = `800 ${scoreFontSize}px system-ui, -apple-system, Segoe UI, sans-serif`;
  }
  context.fillText(scoreText, 82, 760);

  context.fillStyle = "rgba(255,255,255,.85)";
  context.font = "600 50px system-ui, -apple-system, Segoe UI, sans-serif";
  const subject = data.subject.length > 30 ? `${data.subject.slice(0, 27)}…` : data.subject;
  context.fillText(subject, 88, 860);

  const barX = 88;
  const barY = 940;
  const barWidth = 900;
  const ratio = Math.max(0, Math.min(1, data.score / data.totalQuestions));
  context.fillStyle = "rgba(255,255,255,.25)";
  roundedRect(context, barX, barY, barWidth, 24, 12);
  context.fill();
  context.fillStyle = "#6ce3b0";
  roundedRect(context, barX, barY, barWidth * ratio, 24, 12);
  context.fill();

  context.fillStyle = "#ffffff";
  context.font = "700 40px system-ui, -apple-system, Segoe UI, sans-serif";
  const resultLine = data.scorePercentage !== undefined
    ? `${Math.round(data.scorePercentage)}% score${data.examLabel ? ` · ${data.examLabel}` : ""}${data.examYear ? ` ${data.examYear}` : ""}`
    : data.rankPosition !== null && data.participantCount !== null
      ? `Rank ${getOrdinal(data.rankPosition)} of ${data.participantCount}`
      : data.bestScoreThisWeek === null
        ? "Practice challenge"
        : `Best this week: ${data.bestScoreThisWeek}%`;
  context.fillText(resultLine, 88, 1060);
  if (data.completedAt) {
    context.fillStyle = "rgba(255,255,255,.78)";
    context.font = "500 28px system-ui, -apple-system, Segoe UI, sans-serif";
    context.fillText(`Completed ${new Date(data.completedAt).toLocaleDateString()}`, 88, 1140);
  }

  context.fillStyle = "#ffffff";
  roundedRect(context, 68, 1285, 944, 500, 38);
  context.fill();
  context.fillStyle = "#173f9f";
  context.font = "800 34px system-ui, -apple-system, Segoe UI, sans-serif";
  context.fillText("BEAT MY SCORE", 112, 1370);
  context.fillStyle = "#21304e";
  context.font = "600 34px system-ui, -apple-system, Segoe UI, sans-serif";
  context.fillText(data.siteHost, 112, 1450);
  context.fillStyle = "#173f9f";
  context.font = "800 57px system-ui, -apple-system, Segoe UI, sans-serif";
  let codeFontSize = 57;
  while (context.measureText(`Code: ${data.referralCode}`).width > 850 && codeFontSize > 30) {
    codeFontSize -= 3;
    context.font = `800 ${codeFontSize}px system-ui, -apple-system, Segoe UI, sans-serif`;
  }
  context.fillText(data.referralCode ? `Code: ${data.referralCode}` : "Join ROCKCBT for free CBT practice", 112, 1550);
  context.fillStyle = "#56637b";
  context.font = "500 30px system-ui, -apple-system, Segoe UI, sans-serif";
  context.fillText("Practise for free on RockCBT", 112, 1640);
  context.fillStyle = "#ffffff";
  context.font = "600 25px system-ui, -apple-system, Segoe UI, sans-serif";
  context.fillText("Share your score. Challenge your friends.", 88, 1840);
}

async function drawLandscapeResultShareCard(canvas: HTMLCanvasElement, data: ResultShareCardData): Promise<void> {
  const width = 1200;
  const height = 675;
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser cannot create a share card image.");

  const background = context.createLinearGradient(0, 0, width, height);
  background.addColorStop(0, "#123b93");
  background.addColorStop(0.55, "#1754cf");
  background.addColorStop(1, "#2869e5");
  context.fillStyle = background;
  context.fillRect(0, 0, width, height);

  context.globalAlpha = 0.1;
  context.fillStyle = "#ffffff";
  context.beginPath();
  context.arc(1115, 95, 190, 0, Math.PI * 2);
  context.fill();
  context.beginPath();
  context.arc(405, 665, 140, 0, Math.PI * 2);
  context.fill();
  context.globalAlpha = 1;

  await drawBrandLogo(context, 60, 35, 48);
  context.fillStyle = "#ffffff";
  context.font = "700 46px system-ui, -apple-system, Segoe UI, sans-serif";
  context.fillText("RockCBT", 118, 92);

  const fullDisplayName = data.displayName || getFirstName(data.firstName);
  const cardDisplayName = fullDisplayName.length > 30 ? `${fullDisplayName.slice(0, 27)}…` : fullDisplayName;
  const nameAndScore = `${cardDisplayName} scored ${data.score}/${data.totalQuestions}`;
  let titleSize = 76;
  context.font = `800 ${titleSize}px system-ui, -apple-system, Segoe UI, sans-serif`;
  while (context.measureText(nameAndScore).width > 1080 && titleSize > 42) {
    titleSize -= 2;
    context.font = `800 ${titleSize}px system-ui, -apple-system, Segoe UI, sans-serif`;
  }
  context.fillText(nameAndScore, 60, 226);

  const subjectText = [data.examLabel, data.examYear ? String(data.examYear) : null, data.subject].filter(Boolean).join(" · ");
  const subject = subjectText.length > 48 ? `${subjectText.slice(0, 45)}…` : subjectText;
  context.font = "500 40px system-ui, -apple-system, Segoe UI, sans-serif";
  context.fillText(subject, 62, 315);

  const placement = data.scorePercentage !== undefined
    ? `${Math.round(data.scorePercentage)}% score · Practise and improve on ROCKCBT`
    : data.rankPosition !== null && data.participantCount !== null
      ? `Rank ${getOrdinal(data.rankPosition)} of ${data.participantCount}`
      : data.bestScoreThisWeek === null
        ? "Practice challenge"
        : `Best this week: ${data.bestScoreThisWeek}%`;
  context.font = "500 34px system-ui, -apple-system, Segoe UI, sans-serif";
  context.fillText(placement, 62, 380);
  if (data.completedAt) {
    context.fillStyle = "rgba(255,255,255,.78)";
    context.font = "500 24px system-ui, -apple-system, Segoe UI, sans-serif";
    context.fillText(`Completed ${new Date(data.completedAt).toLocaleDateString()}`, 62, 430);
  }

  roundedRect(context, 56, 466, 1088, 142, 52);
  context.fillStyle = "#ffffff";
  context.fill();
  const challengeText = data.referralCode
    ? `Beat my score | ${data.siteHost} | Code: ${data.referralCode}`
    : `Join ROCKCBT | ${data.siteHost} | Free CBT practice`;
  let challengeFontSize = 33;
  context.fillStyle = "#18345f";
  context.font = `600 ${challengeFontSize}px system-ui, -apple-system, Segoe UI, sans-serif`;
  while (context.measureText(challengeText).width > 990 && challengeFontSize > 20) {
    challengeFontSize -= 1;
    context.font = `600 ${challengeFontSize}px system-ui, -apple-system, Segoe UI, sans-serif`;
  }
  context.textAlign = "center";
  context.fillText(challengeText, width / 2, 550);
  context.textAlign = "start";
}

export async function drawReferralShareCard(canvas: HTMLCanvasElement, referralCode: string, siteHost: string): Promise<void> {
  const width = 1000; const height = 630; canvas.width = width; canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser cannot create a share card image.');
  const cardShape = () => roundedRect(context, 14, 14, width - 28, height - 28, 48);
  const background = context.createLinearGradient(0, 0, width, height);
  background.addColorStop(0, '#101a4d');
  background.addColorStop(0.52, '#1748b8');
  background.addColorStop(1, '#4338a8');
  cardShape();
  context.fillStyle = background;
  context.fill();
  context.save();
  cardShape();
  context.clip();

  const shine = context.createRadialGradient(830, 80, 20, 830, 80, 420);
  shine.addColorStop(0, 'rgba(147,197,253,.3)');
  shine.addColorStop(1, 'rgba(147,197,253,0)');
  context.fillStyle = shine;
  context.fillRect(0, 0, width, height);

  context.strokeStyle = 'rgba(255,255,255,.08)';
  context.lineWidth = 2;
  context.beginPath();
  context.arc(945, 420, 270, Math.PI * 1.05, Math.PI * 1.8);
  context.stroke();
  context.beginPath();
  context.arc(945, 420, 310, Math.PI * 1.05, Math.PI * 1.8);
  context.stroke();
  context.restore();

  context.strokeStyle = 'rgba(255,255,255,.24)';
  context.lineWidth = 2;
  cardShape();
  context.stroke();

  await drawBrandLogo(context, 58, 46, 54);
  context.fillStyle = '#ffffff';
  context.font = '800 38px system-ui, -apple-system, Segoe UI, sans-serif';
  context.fillText('ROCKCBT', 126, 83);
  context.fillStyle = 'rgba(255,255,255,.76)';
  context.font = '600 16px system-ui, -apple-system, Segoe UI, sans-serif';
  context.fillText('REFER  •  PRACTISE  •  EARN', 128, 109);

  roundedRect(context, 728, 54, 210, 42, 21);
  context.fillStyle = 'rgba(255,255,255,.12)';
  context.fill();
  context.strokeStyle = 'rgba(255,255,255,.2)';
  context.stroke();
  context.fillStyle = '#ffffff';
  context.font = '700 16px system-ui, -apple-system, Segoe UI, sans-serif';
  context.textAlign = 'center';
  context.fillText('REFERRAL REWARDS', 833, 81);
  context.textAlign = 'start';

  const chipX = 756;
  const chipY = 192;
  const chipWidth = 132;
  const chipHeight = 96;
  const chipGradient = context.createLinearGradient(chipX, chipY, chipX + chipWidth, chipY + chipHeight);
  chipGradient.addColorStop(0, '#f7e7b5');
  chipGradient.addColorStop(0.48, '#cfb873');
  chipGradient.addColorStop(1, '#f3e5b3');
  roundedRect(context, chipX, chipY, chipWidth, chipHeight, 16);
  context.fillStyle = chipGradient;
  context.fill();
  context.strokeStyle = 'rgba(74,54,10,.5)';
  context.lineWidth = 2;
  context.stroke();
  context.strokeStyle = 'rgba(92,70,25,.45)';
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(chipX + 44, chipY + 2);
  context.lineTo(chipX + 44, chipY + chipHeight - 2);
  context.moveTo(chipX + 88, chipY + 2);
  context.lineTo(chipX + 88, chipY + chipHeight - 2);
  context.moveTo(chipX + 2, chipY + 48);
  context.lineTo(chipX + chipWidth - 2, chipY + 48);
  context.stroke();

  context.strokeStyle = 'rgba(255,255,255,.9)';
  context.lineWidth = 6;
  for (const radius of [18, 35, 52]) {
    context.beginPath();
    context.arc(924, 240, radius, -Math.PI / 3, Math.PI / 3);
    context.stroke();
  }

  context.fillStyle = 'rgba(255,255,255,.76)';
  context.font = '700 20px system-ui, -apple-system, Segoe UI, sans-serif';
  context.fillText('EARN', 70, 223);
  context.fillStyle = '#ffffff';
  context.font = '900 138px system-ui, -apple-system, Segoe UI, sans-serif';
  context.fillText('₦500', 62, 365);
  context.fillStyle = '#d8e6ff';
  context.font = '700 27px system-ui, -apple-system, Segoe UI, sans-serif';
  context.fillText('PER SUCCESSFUL SUBSCRIPTION', 72, 408);

  roundedRect(context, 58, 463, 884, 102, 22);
  context.fillStyle = 'rgba(5,15,54,.36)';
  context.fill();
  context.strokeStyle = 'rgba(255,255,255,.19)';
  context.lineWidth = 2;
  context.stroke();

  context.fillStyle = 'rgba(255,255,255,.68)';
  context.font = '600 15px system-ui, -apple-system, Segoe UI, sans-serif';
  context.fillText('YOUR REFERRAL CODE', 84, 493);
  context.fillStyle = '#ffffff';
  context.font = '800 34px system-ui, -apple-system, Segoe UI, sans-serif';
  context.fillText(referralCode || 'ROCKCBT', 84, 540);

  context.strokeStyle = 'rgba(255,255,255,.24)';
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(494, 480);
  context.lineTo(494, 548);
  context.stroke();

  context.fillStyle = 'rgba(255,255,255,.68)';
  context.font = '600 15px system-ui, -apple-system, Segoe UI, sans-serif';
  context.fillText('INVITE AT', 530, 493);
  let hostFontSize = 25;
  context.font = `700 ${hostFontSize}px system-ui, -apple-system, Segoe UI, sans-serif`;
  while (context.measureText(siteHost).width > 370 && hostFontSize > 16) {
    hostFontSize -= 1;
    context.font = `700 ${hostFontSize}px system-ui, -apple-system, Segoe UI, sans-serif`;
  }
  context.fillStyle = '#ffffff';
  context.fillText(siteHost, 530, 540);

  context.fillStyle = 'rgba(255,255,255,.65)';
  context.font = '600 14px system-ui, -apple-system, Segoe UI, sans-serif';
  context.fillText('SHARE YOUR LINK TO EARN', 70, 600);
  context.textAlign = 'right';
  context.fillText('ROCKCBT  •  LEARN. PRACTISE. SUCCEED.', 930, 600);
  context.textAlign = 'start';
}
async function drawBrandLogo(context: CanvasRenderingContext2D, x: number, y: number, size: number): Promise<void> {
  const image = new Image();
  image.src = logoImg;
  try {
    if (typeof image.decode === "function") await image.decode();
    else await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("Logo could not be loaded."));
    });
    context.drawImage(image, x, y, size, size);
  } catch {
    // Keep the share card usable if the logo asset cannot be decoded.
  }
}

function roundedRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const corner = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + corner, y);
  context.arcTo(x + width, y, x + width, y + height, corner);
  context.arcTo(x + width, y + height, x, y + height, corner);
  context.arcTo(x, y + height, x, y, corner);
  context.arcTo(x, y, x + width, y, corner);
  context.closePath();
}

export function getOrdinal(value: number): string {
  const remainder = value % 100;
  if (remainder >= 11 && remainder <= 13) return `${value}th`;
  switch (value % 10) {
    case 1: return `${value}st`;
    case 2: return `${value}nd`;
    case 3: return `${value}rd`;
    default: return `${value}th`;
  }
}

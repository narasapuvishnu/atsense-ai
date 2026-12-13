import PDFDocument from 'pdfkit';
import { StructuredResume } from '../schemas/tailoredResume.schema';

export class PdfGeneratorService {
  /**
   * Generates a clean, single-column, A4, ATS-friendly PDF buffer with
   * selectable text, clickable hyperlinks, and zero branding/watermarks.
   */
  async generatePdfBuffer(resume: StructuredResume): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      try {
        const doc = new PDFDocument({
          size: 'A4', // 595.28 x 841.89 pt
          margins: { top: 38, bottom: 38, left: 44, right: 44 },
          info: {
            Title: `${resume.contact.name} - Resume`,
            Author: resume.contact.name,
            Subject: 'Resume',
          },
        });

        const chunks: Buffer[] = [];
        doc.on('data', (chunk: Buffer) => chunks.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', err => reject(err));

        const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
        const leftX = doc.page.margins.left;
        const bottomLimit = doc.page.height - doc.page.margins.bottom;

        // Compact spacing for fresher / concise resumes to fit cleanly on 1 page when possible
        const totalContentCount =
          resume.experience.reduce((a, e) => a + 1 + e.bullets.length, 0) +
          resume.projects.reduce((a, p) => a + 1 + p.bullets.length, 0) +
          resume.education.length +
          resume.certifications.length +
          resume.awards.length;
        const isCompact = totalContentCount <= 22;
        const bodySize = isCompact ? 9.5 : 10;
        const headingSize = isCompact ? 10.5 : 11;
        const lineGap = isCompact ? 1.5 : 2;

        const ensureSpace = (neededHeight: number) => {
          if (doc.y + neededHeight > bottomLimit) {
            doc.addPage();
          }
        };

        const renderSectionHeading = (title: string) => {
          ensureSpace(28);
          doc.moveDown(isCompact ? 0.45 : 0.6);
          doc
            .font('Helvetica-Bold')
            .fontSize(headingSize)
            .fillColor('#111827')
            .text(title.toUpperCase(), leftX, doc.y, { width: pageWidth });
          const lineY = doc.y + 1;
          doc
            .moveTo(leftX, lineY)
            .lineTo(leftX + pageWidth, lineY)
            .lineWidth(0.75)
            .strokeColor('#374151')
            .stroke();
          doc.y = lineY + 5;
        };

        const renderBullet = (text: string) => {
          const textHeight = doc.heightOfString(text, {
            width: pageWidth - 14,
            lineGap,
          });
          ensureSpace(textHeight + 4);
          const startY = doc.y;
          doc
            .font('Helvetica')
            .fontSize(bodySize)
            .fillColor('#1f2937')
            .text('•', leftX + 2, startY, { width: 10, continued: false });
          doc
            .font('Helvetica')
            .fontSize(bodySize)
            .fillColor('#1f2937')
            .text(text, leftX + 14, startY, {
              width: pageWidth - 14,
              lineGap,
            });
          doc.moveDown(isCompact ? 0.15 : 0.25);
        };

        // ── Header (Candidate Name & Contact) ───────────────────────────────
        doc
          .font('Helvetica-Bold')
          .fontSize(18)
          .fillColor('#0f172a')
          .text(resume.contact.name, leftX, doc.y, {
            width: pageWidth,
            align: 'center',
          });

        doc.moveDown(0.2);

        // Plain contact items (phone, location)
        const plainContactItems: string[] = [];
        if (resume.contact.phone) plainContactItems.push(resume.contact.phone);
        if (resume.contact.location) plainContactItems.push(resume.contact.location);

        if (plainContactItems.length > 0) {
          doc
            .font('Helvetica')
            .fontSize(9)
            .fillColor('#374151')
            .text(plainContactItems.join('  |  '), leftX, doc.y, {
              width: pageWidth,
              align: 'center',
            });
        }

        // Hyperlink contact items (Email, LinkedIn, GitHub, Portfolio)
        const linkItems: Array<{ label: string; url: string }> = [];
        if (resume.contact.email) {
          linkItems.push({
            label: resume.contact.email,
            url: `mailto:${resume.contact.email}`,
          });
        }
        if (resume.contact.linkedin) {
          linkItems.push({
            label: resume.contact.linkedin.replace(/^https?:\/\/(www\.)?/i, ''),
            url: this.ensureProtocol(resume.contact.linkedin),
          });
        }
        if (resume.contact.github) {
          linkItems.push({
            label: resume.contact.github.replace(/^https?:\/\/(www\.)?/i, ''),
            url: this.ensureProtocol(resume.contact.github),
          });
        }
        if (resume.contact.portfolio) {
          linkItems.push({
            label: resume.contact.portfolio.replace(/^https?:\/\/(www\.)?/i, ''),
            url: this.ensureProtocol(resume.contact.portfolio),
          });
        }

        if (linkItems.length > 0) {
          doc.moveDown(0.15);
          this.renderCenteredHyperlinks(doc, linkItems, leftX, pageWidth, 8.8);
        }

        // ── Professional Summary ─────────────────────────────────────────────
        if (resume.summary.text.trim()) {
          renderSectionHeading('Professional Summary');
          doc
            .font('Helvetica')
            .fontSize(bodySize)
            .fillColor('#1f2937')
            .text(resume.summary.text.trim(), leftX, doc.y, {
              width: pageWidth,
              lineGap,
            });
        }

        // ── Technical Skills (Immutable) ─────────────────────────────────────
        if (resume.skills.categories.length > 0 || resume.skills.rawText.trim()) {
          renderSectionHeading('Technical Skills');
          if (resume.skills.categories.length > 0) {
            for (const cat of resume.skills.categories) {
              ensureSpace(16);
              const labelPrefix = `${cat.label}: `;
              doc
                .font('Helvetica-Bold')
                .fontSize(bodySize)
                .fillColor('#111827')
                .text(labelPrefix, leftX, doc.y, {
                  width: pageWidth,
                  continued: true,
                });
              doc
                .font('Helvetica')
                .fontSize(bodySize)
                .fillColor('#1f2937')
                .text(cat.items.join(', '), {
                  lineGap,
                });
            }
          } else {
            doc
              .font('Helvetica')
              .fontSize(bodySize)
              .fillColor('#1f2937')
              .text(resume.skills.rawText.trim(), leftX, doc.y, {
                width: pageWidth,
                lineGap,
              });
          }
        }

        // ── Experience ───────────────────────────────────────────────────────
        if (resume.experience.length > 0) {
          renderSectionHeading('Experience');
          for (const exp of resume.experience) {
            ensureSpace(32);
            const titleLine = [exp.title, exp.company].filter(Boolean).join(' — ');
            const rightMeta = [exp.location, exp.dates].filter(Boolean).join(' | ');

            const startY = doc.y;
            doc
              .font('Helvetica-Bold')
              .fontSize(bodySize + 0.3)
              .fillColor('#111827')
              .text(titleLine, leftX, startY, {
                width: rightMeta ? pageWidth * 0.68 : pageWidth,
              });
            const afterTitleY = doc.y;

            if (rightMeta) {
              doc
                .font('Helvetica')
                .fontSize(bodySize - 0.5)
                .fillColor('#4b5563')
                .text(rightMeta, leftX + pageWidth * 0.68, startY, {
                  width: pageWidth * 0.32,
                  align: 'right',
                });
            }
            doc.y = Math.max(afterTitleY, doc.y) + 2;

            for (const bullet of exp.bullets) {
              renderBullet(bullet.text);
            }
            doc.moveDown(isCompact ? 0.2 : 0.35);
          }
        }

        // ── Projects ─────────────────────────────────────────────────────────
        if (resume.projects.length > 0) {
          renderSectionHeading('Projects');
          for (const proj of resume.projects) {
            ensureSpace(28);
            const startY = doc.y;
            const headerLeft = proj.techStack ? `${proj.name} | ${proj.techStack}` : proj.name;

            doc
              .font('Helvetica-Bold')
              .fontSize(bodySize + 0.3)
              .fillColor('#111827')
              .text(headerLeft, leftX, startY, {
                width: proj.url || proj.dates ? pageWidth * 0.72 : pageWidth,
              });
            const afterNameY = doc.y;

            if (proj.url) {
              const urlHref = this.ensureProtocol(proj.url);
              const displayUrl = proj.url.replace(/^https?:\/\/(www\.)?/i, '');
              doc
                .font('Helvetica')
                .fontSize(8.5)
                .fillColor('#1d4ed8')
                .text(displayUrl, leftX + pageWidth * 0.72, startY, {
                  width: pageWidth * 0.28,
                  align: 'right',
                  link: urlHref,
                  underline: true,
                });
            } else if (proj.dates) {
              doc
                .font('Helvetica')
                .fontSize(bodySize - 0.5)
                .fillColor('#4b5563')
                .text(proj.dates, leftX + pageWidth * 0.72, startY, {
                  width: pageWidth * 0.28,
                  align: 'right',
                });
            }

            doc.y = Math.max(afterNameY, doc.y) + 2;

            for (const bullet of proj.bullets) {
              renderBullet(bullet.text);
            }
            doc.moveDown(isCompact ? 0.2 : 0.35);
          }
        }

        // ── Education (Immutable) ────────────────────────────────────────────
        if (resume.education.length > 0) {
          renderSectionHeading('Education');
          for (const edu of resume.education) {
            ensureSpace(26);
            const startY = doc.y;
            doc
              .font('Helvetica-Bold')
              .fontSize(bodySize + 0.2)
              .fillColor('#111827')
              .text(edu.institution || edu.degree, leftX, startY, {
                width: edu.dates ? pageWidth * 0.72 : pageWidth,
              });
            const afterInstY = doc.y;

            if (edu.dates) {
              doc
                .font('Helvetica')
                .fontSize(bodySize - 0.5)
                .fillColor('#4b5563')
                .text(edu.dates, leftX + pageWidth * 0.72, startY, {
                  width: pageWidth * 0.28,
                  align: 'right',
                });
            }
            doc.y = Math.max(afterInstY, doc.y);

            const subLine = [
              edu.institution && edu.degree ? edu.degree : '',
              edu.gpaOrPercentage,
              edu.details,
            ]
              .filter(Boolean)
              .join('  |  ');

            if (subLine) {
              doc
                .font('Helvetica')
                .fontSize(bodySize)
                .fillColor('#374151')
                .text(subLine, leftX, doc.y, { width: pageWidth, lineGap });
            }
            doc.moveDown(0.25);
          }
        }

        // ── Certifications (Immutable) ───────────────────────────────────────
        if (resume.certifications.length > 0) {
          renderSectionHeading('Certifications');
          for (const cert of resume.certifications) {
            renderBullet(cert.text);
          }
        }

        // ── Achievements & Awards ────────────────────────────────────────────
        if (resume.awards.length > 0) {
          renderSectionHeading('Achievements & Awards');
          for (const award of resume.awards) {
            renderBullet(award.text);
          }
        }

        // ── Other Preserved Sections ─────────────────────────────────────────
        for (const other of resume.otherSections || []) {
          if (other.items.length > 0) {
            renderSectionHeading(other.title);
            for (const item of other.items) {
              renderBullet(item);
            }
          }
        }

        doc.end();
      } catch (err) {
        reject(err);
      }
    });
  }

  private renderCenteredHyperlinks(
    doc: PDFKit.PDFDocument,
    items: Array<{ label: string; url: string }>,
    leftX: number,
    pageWidth: number,
    fontSize: number
  ): void {
    doc.font('Helvetica').fontSize(fontSize);
    const sep = '  |  ';
    const sepWidth = doc.widthOfString(sep);
    const totalWidth =
      items.reduce((sum, item) => sum + doc.widthOfString(item.label), 0) +
      sepWidth * Math.max(0, items.length - 1);

    let cursorX = leftX + Math.max(0, (pageWidth - totalWidth) / 2);
    const y = doc.y;

    // Wrap cleanly onto multiple lines if contact links exceed pageWidth
    if (totalWidth > pageWidth) {
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        doc
          .fillColor('#1d4ed8')
          .text(item.label, leftX, doc.y, {
            width: pageWidth,
            align: 'center',
            link: item.url,
            underline: true,
          });
      }
      return;
    }

    items.forEach((item, idx) => {
      const w = doc.widthOfString(item.label);
      doc
        .fillColor('#1d4ed8')
        .text(item.label, cursorX, y, {
          link: item.url,
          underline: true,
          lineBreak: false,
        });
      cursorX += w;

      if (idx < items.length - 1) {
        doc
          .fillColor('#6b7280')
          .text(sep, cursorX, y, { lineBreak: false });
        cursorX += sepWidth;
      }
    });

    doc.x = leftX;
    doc.y = y + fontSize + 4;
  }

  private ensureProtocol(url: string): string {
    if (/^(https?:\/\/|mailto:)/i.test(url)) return url;
    return `https://${url}`;
  }
}

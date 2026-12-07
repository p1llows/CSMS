import React from 'react';

const PAGE_1_ROWS = 12;
const NEXT_PAGE_ROWS = 16;
const MIN_TEMPLATE_ROWS = 18;

/**
 * Browser-printable DMMMSU-TM-F009 (Rev. No. 00) Attendance Sheet.
 */
const PrintableAttendanceSheet = ({
  title = '',
  venue = '',
  date = '',
  students = [],
  occupation = '',
  agency = '',
  extraBlankRows = 0,
}) => {
  const extra = Math.max(0, Math.min(50, Number(extraBlankRows) || 0));
  const totalRows = Math.max(MIN_TEMPLATE_ROWS, students.length + extra);

  const allRows = Array.from({ length: totalRows }, (_, idx) => {
    const stu = students[idx];
    return {
      num: stu ? idx + 1 : '',
      name: stu?.name || '',
      email: stu?.email || '',
      occupation: stu ? occupation : '',
      agency: stu ? agency : '',
    };
  });

  const pages = [];
  pages.push(allRows.slice(0, PAGE_1_ROWS));
  for (let i = PAGE_1_ROWS; i < allRows.length; i += NEXT_PAGE_ROWS) {
    pages.push(allRows.slice(i, i + NEXT_PAGE_ROWS));
  }

  return (
    <div id="iso-sheet-print" className="hidden print:block bg-white text-black font-sans">
      {pages.map((pageRows, pageIndex) => {
        const isLastPage = pageIndex === pages.length - 1;
        return (
          <div
            key={pageIndex}
            className="w-full bg-white text-black"
            style={{ pageBreakAfter: isLastPage ? 'auto' : 'always' }}
          >
            {/* Header Box */}
            <table className="w-full border-collapse border border-black mb-3">
              <tbody>
                <tr>
                  <td className="border border-black w-[160px] py-1.5 px-2 text-center align-middle">
                    <img
                      src="/dmmmsu-seal.png"
                      alt="DMMMSU Seal"
                      className="h-14 w-14 object-contain mx-auto"
                    />
                  </td>
                  <td className="border border-black text-center align-middle font-bold text-base tracking-wide">
                    ATTENDANCE SHEET
                  </td>
                </tr>
              </tbody>
            </table>

            {/* Metadata Block (Page 1 only, matching DMMMSU-TM-F009) */}
            {pageIndex === 0 && (
              <div className="mb-3 space-y-1.5 text-[11px]">
                <div className="flex items-end gap-2">
                  <span className="font-bold w-[115px] shrink-0">Title of Activity:</span>
                  <span className="border-b border-black flex-1 min-h-[16px] font-semibold px-1">
                    {title}
                  </span>
                </div>
                <div className="flex items-end gap-2">
                  <span className="font-bold w-[115px] shrink-0">Venue:</span>
                  <span className="border-b border-black flex-1 min-h-[16px] px-1">
                    {venue}
                  </span>
                </div>
                <div className="flex items-end gap-2">
                  <span className="font-bold w-[115px] shrink-0">Date:</span>
                  <span className="border-b border-black flex-1 min-h-[16px] px-1">
                    {date}
                  </span>
                </div>
              </div>
            )}

            {/* Main Attendance Table */}
            <table className="w-full border-collapse border border-black text-[9.5px]">
              <thead>
                <tr>
                  <th rowSpan={2} className="border border-black w-[26px] py-1 px-1 text-center font-bold" />
                  <th rowSpan={2} className="border border-black w-[18%] py-1 px-1.5 text-center font-bold">
                    NAME
                  </th>
                  <th rowSpan={2} className="border border-black w-[12%] py-1 px-1.5 text-center font-bold">
                    ADDRESS
                  </th>
                  <th rowSpan={2} className="border border-black w-[9%] py-1 px-1 text-center font-bold">
                    OCCUPATION/ POSITION
                  </th>
                  <th rowSpan={2} className="border border-black w-[8%] py-1 px-1 text-center font-bold">
                    AGENCY
                  </th>
                  <th rowSpan={2} className="border border-black w-[19%] py-1 px-1.5 text-center font-bold">
                    <div>CONTACT DETAILS</div>
                    <div className="font-normal text-[8.5px]">(Mobile Number and e-mail address)</div>
                  </th>
                  <th rowSpan={2} className="border border-black w-[34px] py-1 px-1 text-center font-bold">
                    <div>Sex</div>
                    <div className="font-normal text-[8.5px]">(M/F)</div>
                  </th>
                  <th colSpan={2} className="border border-black w-[11%] py-1 px-1 text-center font-bold leading-tight">
                    Would you allow us to take pictures of you for official documentation purposes only?
                  </th>
                  <th colSpan={2} className="border border-black w-[11%] py-1 px-1 text-center font-bold leading-tight">
                    Would you allow us to share your photos in social media or email for official purposes only?
                  </th>
                  <th rowSpan={2} className="border border-black w-[10%] py-1 px-1.5 text-center font-bold">
                    SIGNATURE
                  </th>
                </tr>
                <tr>
                  <th className="border border-black py-0.5 px-1 text-center font-bold text-[8.5px]">Yes</th>
                  <th className="border border-black py-0.5 px-1 text-center font-bold text-[8.5px]">No</th>
                  <th className="border border-black py-0.5 px-1 text-center font-bold text-[8.5px]">Yes</th>
                  <th className="border border-black py-0.5 px-1 text-center font-bold text-[8.5px]">No</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((row, rIdx) => (
                  <tr key={rIdx} className="h-[26px]">
                    <td className="border border-black px-1 py-0.5 text-center">{row.num}</td>
                    <td className="border border-black px-1.5 py-0.5 font-medium break-words">{row.name}</td>
                    <td className="border border-black px-1 py-0.5" />
                    <td className="border border-black px-1 py-0.5 text-center">{row.occupation}</td>
                    <td className="border border-black px-1 py-0.5 text-center">{row.agency}</td>
                    <td className="border border-black px-1.5 py-0.5 text-[8.5px] break-all">{row.email}</td>
                    <td className="border border-black px-1 py-0.5" />
                    <td className="border border-black px-1 py-0.5" />
                    <td className="border border-black px-1 py-0.5" />
                    <td className="border border-black px-1 py-0.5" />
                    <td className="border border-black px-1 py-0.5" />
                    <td className="border border-black px-1 py-0.5" />
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Footer */}
            <div className="mt-2 text-[9px] leading-tight text-black">
              <div>DMMMSU-TM-F009</div>
              <div>Rev. No. 00 (01.25.2021)</div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default PrintableAttendanceSheet;

import de101Schema from '../../data/schemas/DE101_102_Schema.sql?raw';
import de201Schema from '../../data/schemas/DE201_202_Schema.sql?raw';
import de301Schema from '../../data/schemas/DE301_302_Schema.sql?raw';
import de101Data from '../../Du lieu/DE101_102_DuLieu.sql?raw';
import de201Data from '../../Du lieu/DE201_202_DuLieu.sql?raw';
import de301Data from '../../Du lieu/DE301_302_DuLieu.sql?raw';

export const EXAM_SQL = {
  101: { schema: de101Schema, data: de101Data, logicalDb: 'QLPT', db: 'CQ_DE101' },
  102: { schema: de101Schema, data: de101Data, logicalDb: 'QLPT', db: 'CQ_DE102' },
  201: { schema: de201Schema, data: de201Data, logicalDb: 'QLPT', db: 'CQ_DE201' },
  202: { schema: de201Schema, data: de201Data, logicalDb: 'QLPT', db: 'CQ_DE202' },
  301: { schema: de301Schema, data: de301Data, logicalDb: 'QLKB', db: 'CQ_DE301' },
  302: { schema: de301Schema, data: de301Data, logicalDb: 'QLKB', db: 'CQ_DE302' },
};

export const DATA_FILES = [
  {
    id: 'de101_data',
    name: 'DE101_102_DuLieu.sql',
    folder: 'Du lieu',
    desc: 'Dữ liệu mẫu cho Đề 101 & Đề 102 (QLPT)',
    content: de101Data,
  },
  {
    id: 'de201_data',
    name: 'DE201_202_DuLieu.sql',
    folder: 'Du lieu',
    desc: 'Dữ liệu mẫu cho Đề 201 & Đề 202 (QLPT có LoaiPT)',
    content: de201Data,
  },
  {
    id: 'de301_data',
    name: 'DE301_302_DuLieu.sql',
    folder: 'Du lieu',
    desc: 'Dữ liệu mẫu cho Đề 301 & Đề 302 (QLKB)',
    content: de301Data,
  },
  {
    id: 'de101_schema',
    name: 'DE101_102_Schema.sql',
    folder: 'data/schemas',
    desc: 'DDL tham khảo cho Đề 101 & Đề 102 — không được tự chạy vào bài làm',
    content: de101Schema,
  },
  {
    id: 'de201_schema',
    name: 'DE201_202_Schema.sql',
    folder: 'data/schemas',
    desc: 'DDL tham khảo cho Đề 201 & Đề 202 — không được tự chạy vào bài làm',
    content: de201Schema,
  },
  {
    id: 'de301_schema',
    name: 'DE301_302_Schema.sql',
    folder: 'data/schemas',
    desc: 'DDL tham khảo cho Đề 301 & Đề 302 — không được tự chạy vào bài làm',
    content: de301Schema,
  },
];

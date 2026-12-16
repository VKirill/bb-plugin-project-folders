/**
 * Tiny 11-language lookup for strings read synchronously during plugin
 * registration (`navPanel`, `threadList`, `sidebarFooter`, `threadAction`)
 * before the user's full lazy locale chunk finishes downloading.
 */
export const bootTranslations: Record<string, Readonly<Record<string, string>>> = {
  en: {
    "Проекты и разделы": "Projects & Sections",
    "Требуют внимания": "Needs attention",
    "Скопировать @thread:ID": "Copy @thread:ID",
    "Вставить в текущий чат": "Insert into current chat",
  },
  es: {
    "Проекты и разделы": "Proyectos y secciones",
    "Требуют внимания": "Requieren atención",
    "Скопировать @thread:ID": "Copiar @thread:ID",
    "Вставить в текущий чат": "Insertar en el chat actual",
  },
  fr: {
    "Проекты и разделы": "Projets et sections",
    "Требуют внимания": "À vérifier",
    "Скопировать @thread:ID": "Copier @thread:ID",
    "Вставить в текущий чат": "Insérer dans le chat actuel",
  },
  de: {
    "Проекты и разделы": "Projekte und Bereiche",
    "Требуют внимания": "Erfordert Aufmerksamkeit",
    "Скопировать @thread:ID": "@thread:ID kopieren",
    "Вставить в текущий чат": "In aktuellen Chat einfügen",
  },
  pt: {
    "Проекты и разделы": "Projetos e seções",
    "Требуют внимания": "Precisam de atenção",
    "Скопировать @thread:ID": "Copiar @thread:ID",
    "Вставить в текущий чат": "Inserir no chat atual",
  },
  zh: {
    "Проекты и разделы": "项目与分区",
    "Требуют внимания": "需要关注",
    "Скопировать @thread:ID": "复制 @thread:ID",
    "Вставить в текущий чат": "插入到当前聊天",
  },
  ja: {
    "Проекты и разделы": "プロジェクトとセクション",
    "Требуют внимания": "要確認",
    "Скопировать @thread:ID": "@thread:ID をコピー",
    "Вставить в текущий чат": "現在のチャットに挿入",
  },
  ko: {
    "Проекты и разделы": "프로젝트 및 섹션",
    "Требуют внимания": "확인 필요",
    "Скопировать @thread:ID": "@thread:ID 복사",
    "Вставить в текущий чат": "현재 채팅에 삽입",
  },
  hi: {
    "Проекты и разделы": "प्रोजेक्ट और अनुभाग",
    "Требуют внимания": "ध्यान आवश्यक",
    "Скопировать @thread:ID": "@thread:ID कॉपी करें",
    "Вставить в текущий чат": "मौजूदा चैट में डालें",
  },
  ar: {
    "Проекты и разделы": "المشاريع والأقسام",
    "Требуют внимания": "تتطلب انتباهًا",
    "Скопировать @thread:ID": "نسخ @thread:ID",
    "Вставить в текущий чат": "إدراج في المحادثة الحالية",
  },
};

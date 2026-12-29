export type BlogPostStatus = "draft" | "published" | "archived";

export interface BlogCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  display_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface BlogResource {
  title: string;
  description?: string;
  url: string;
  type?: "pdf" | "worksheet" | "external" | "practice";
}

export interface BlogQuizOption {
  id: string;
  text: string;
}

export interface BlogQuizQuestion {
  id: string;
  question: string;
  options: BlogQuizOption[];
  correct_option_id: string;
  explanation?: string;
}

export interface BlogInteractiveQuiz {
  title?: string;
  questions: BlogQuizQuestion[];
}

export interface BlogPost {
  id: string;
  category_id: string | null;
  title: string;
  slug: string;
  excerpt: string;
  content_markdown: string;
  content_html: string | null;
  status: BlogPostStatus;
  featured: boolean;
  author_name: string;
  reviewer_name: string | null;
  reviewed_at: string | null;
  cover_image_path: string | null;
  cover_image_alt: string | null;
  cover_image_width: number;
  cover_image_alignment: "left" | "center" | "right";
  cover_image_caption: string | null;
  seo_title: string | null;
  seo_description: string | null;
  canonical_url: string | null;
  tags: string[];
  reading_time_minutes: number;
  interactive_quiz: BlogInteractiveQuiz | null;
  resources: BlogResource[];
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface BlogPostWithCategory extends BlogPost {
  category: Pick<BlogCategory, "id" | "name" | "slug"> | null;
}

export interface BlogTableOfContentsItem {
  id: string;
  text: string;
  level: 2 | 3;
}

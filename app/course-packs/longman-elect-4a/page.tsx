import type { Metadata } from 'next';
import CoursePack from '@/components/teacher/longman-course-pack';

export const metadata: Metadata = {
  title: 'Primary Longman Elect 4A · CWriteLite',
  description: 'Preview six Primary 4 writing missions aligned to Primary Longman Elect 4A, second edition.',
};

export default function LongmanCoursePackPage() {
  return <CoursePack />;
}

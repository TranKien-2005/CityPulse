/* Hash của ứng dụng. Mọi hash khác (kể cả rỗng và #gioi-thieu) mở trang giới thiệu. */
export const appRoutes = ['ban-do', 'bao-cao', 'van-hanh'];
export const isAppHash = (hash = location.hash) => appRoutes.includes(hash.replace(/^#/, ''));

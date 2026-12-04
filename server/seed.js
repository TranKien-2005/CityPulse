const examples = [
  ['Ngập nước đoạn Nguyễn Hữu Cảnh', 'Nước dâng sát lề sau mưa lớn. Xe máy lưu thông chậm ở dưới chân cầu.', 'Nguyễn Hữu Cảnh, Bình Thạnh', 'flood', 'submitted', 10.7939, 106.7167, 8],
  ['Ổ gà lớn trên đường Điện Biên Phủ', 'Ổ gà sâu trên làn xe máy, mặt đường bong tróc sát giao lộ.', 'Điện Biên Phủ, Bình Thạnh', 'road', 'in_progress', 10.8024, 106.7086, 19],
  ['Rác tồn đọng cạnh chợ Bến Thành', 'Nhiều túi rác sinh hoạt chưa được thu gom và tràn ra lối đi bộ.', 'Lê Thánh Tôn, trung tâm TP.HCM', 'waste', 'submitted', 10.773, 106.6971, 36],
  ['Đèn đường tắt trên đường Tôn Đức Thắng', 'Một đoạn đường mất chiếu sáng từ tối qua, người đi bộ khó quan sát.', 'Tôn Đức Thắng, Bến Bạch Đằng', 'light', 'resolved', 10.7767, 106.7067, 52],
  ['Mặt đường bong tróc tại ngã tư', 'Mặt nhựa bị tróc và lún ngay đầu làn rẽ, để lại đá dăm rải rác.', 'Nguyễn Đình Chiểu, trung tâm TP.HCM', 'road', 'submitted', 10.7828, 106.6941, 83],
  ['Nước tràn qua lối xuống hầm Thủ Thiêm', 'Mưa lớn gây ngập cục bộ ở đường dẫn, nước chưa rút hết.', 'Đại lộ Mai Chí Thọ, Thủ Thiêm', 'flood', 'in_progress', 10.7732, 106.722, 95],
  ['Rác xây dựng gần chân cầu', 'Xà bần và gạch vỡ xếp thành đống sát lối xuống cầu.', 'Cầu Khánh Hội, Bến Vân Đồn', 'waste', 'in_progress', 10.7673, 106.7018, 148],
  ['Hàng đèn hẻm chớp tắt liên tục', 'Ba đèn chiếu sáng công cộng nhấp nháy vào buổi tối.', 'Trần Quang Khải, Tân Định', 'light', 'submitted', 10.7923, 106.6905, 240],
  ['Cành cây cản lối đi bộ', 'Một cành lớn rơi xuống vỉa hè sau cơn mưa.', 'Công viên 23 Tháng 9', 'other', 'resolved', 10.7675, 106.6902, 360],
  ['Điểm ngập sau mưa gần bờ kênh', 'Nước đọng trên đoạn đường sát kênh, phủ hết một làn xe.', 'Trường Sa, Phú Nhuận', 'flood', 'resolved', 10.7943, 106.6794, 490],
  ['Thùng rác tràn trên vỉa hè', 'Thùng rác cạnh bến xe buýt đầy từ sáng, chai nhựa rơi ra đường.', 'Nguyễn Văn Linh, Tân Thuận', 'waste', 'submitted', 10.7528, 106.7286, 600],
  ['Vỉa hè bị sụt gần trường học', 'Gạch lát bị lún sâu trước khu vực cổng trường.', 'Phan Đăng Lưu, Bình Thạnh', 'road', 'in_progress', 10.8048, 106.6916, 700],
  ['Cột đèn công cộng không sáng', 'Hai bóng đèn cạnh lối qua đường không sáng nhiều đêm.', 'Đường D2, Bình An', 'light', 'in_progress', 10.7922, 106.7382, 850],
  ['Đường nứt gần bến xe buýt', 'Vết nứt dài trên mặt nhựa đã được đánh dấu.', 'Nguyễn Trãi, TP.HCM', 'road', 'resolved', 10.761, 106.6808, 1180],
  ['Rác sinh hoạt ở lối xuống kênh', 'Túi rác bị bỏ ở sát mương thoát nước.', 'Hoàng Sa, Đa Kao', 'waste', 'submitted', 10.7932, 106.6994, 1460],
  ['Ngập đầu hẻm gần cầu Tân Thuận', 'Nước dâng sau cơn mưa, người dân phải đi vòng.', 'Huỳnh Tấn Phát, Tân Thuận', 'flood', 'in_progress', 10.752, 106.728, 1780],
  ['Biển báo giao thông bị nghiêng', 'Biển báo nghiêng ra đường sau mưa giông.', 'Võ Văn Tần, TP.HCM', 'other', 'submitted', 10.7759, 106.6888, 1960],
  ['Đèn chiếu sáng ven sông bị hỏng', 'Bóng đèn tại lối đi bộ ven sông đã được thay.', 'Công viên bờ sông Sài Gòn, Thủ Thiêm', 'light', 'resolved', 10.7782, 106.7132, 2200],
];

/* Số người dân bấm "Tôi cũng gặp" trên từng báo cáo mẫu */
const sampleConfirmations = [14, 6, 9, 3, 4, 11, 5, 7, 0, 2, 3, 2, 1, 0, 2, 8, 1, 0];

export function seedReports(store) {
  const now = Date.now();
  for (const [index, [title, description, address, category, status, lat, lng, age]] of examples.entries()) {
    const id = `CP-${String(18 - index).padStart(4, '0')}`;
    store.insertReport({
      id, title, description, address, category, lat, lng, sample: 1,
      confirmations: sampleConfirmations[index] ?? 0,
      createdAt: new Date(now - age * 60_000).toISOString(),
    });
    let version = 1;
    if (status !== 'submitted') {
      store.changeStatus(id, 'in_progress', 'Đã tiếp nhận và phân công đội phụ trách kiểm tra hiện trường.', version++, new Date(now - age * 45_000).toISOString());
    }
    if (status === 'resolved') {
      store.changeStatus(id, 'resolved', 'Đội phụ trách đã xử lý và xác nhận tại hiện trường.', version, new Date(now - age * 20_000).toISOString());
    }
  }
}

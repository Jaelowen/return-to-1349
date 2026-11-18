const roamUrl = '/sub-pack-2/roam/index';

Page({
  data: {
    loading: true,
    error: '',
  },
  onLoad() {
    this.openRoam();
  },
  openRoam() {
    this.setData({ loading: true, error: '' });
    wx.redirectTo({
      url: roamUrl,
      fail: (error) => {
        console.warn('[Backlund route]', error.errMsg);
        this.setData({ loading: false, error: '街景加载失败，请重试。' });
      },
    });
  },
});

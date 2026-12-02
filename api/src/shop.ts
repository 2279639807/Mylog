/** 积分商店的商品；效果直接落在 users 表上 */

export interface ShopItem {
  id: string;
  name: string;
  desc: string;
  cost: number;
  icon: string;
  once?: boolean;
}

export const SHOP_ITEMS: ShopItem[] = [
  {
    id: 'photo3',
    name: '照片墙 +3 张',
    desc: '照片墙容量从 15 张扩到 18 张，可以重复买',
    cost: 60,
    icon: 'image',
  },
  {
    id: 'ring',
    name: '头像光环',
    desc: '给自己的头像加一圈会发光的光环，名片里也能看到',
    cost: 40,
    icon: 'heart',
    once: true,
  },
  {
    id: 'title_night',
    name: '称号「夜航员」',
    desc: '挂在名片和文章作者卡上的称号，和守岛人二选一',
    cost: 50,
    icon: 'tag',
    once: true,
  },
  {
    id: 'title_keeper',
    name: '称号「守岛人」',
    desc: '另一个称号，和夜航员二选一',
    cost: 50,
    icon: 'tag',
    once: true,
  },
];

export function findItem(id: string): ShopItem | undefined {
  return SHOP_ITEMS.find((i) => i.id === id);
}

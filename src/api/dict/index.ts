import { request } from '@/utils/request'

export interface Dict {
  key: string
  value: string
}

/**
 * 获取储能运行模式（字典 store 中「运行模式」字典的数据源）
 */
export const getDictList = () => {
  return request.get<Dict[]>('/dict')
}

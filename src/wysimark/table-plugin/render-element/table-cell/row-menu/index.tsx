import { TableCellElement } from '../../../types'
import { AxisMenu } from '../axis-menu'
export function RowMenu({cellElement,rowIndex}:{cellElement:TableCellElement;rowIndex?:number}) { return <AxisMenu cellElement={cellElement} axis="row" rowIndex={rowIndex} /> }

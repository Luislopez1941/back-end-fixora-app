import { Injectable } from '@nestjs/common';
import { CreateDasboardDto } from './dto/create-dasboard.dto';
import { UpdateDasboardDto } from './dto/update-dasboard.dto';

@Injectable()
export class DasboardService {
  create(createDasboardDto: CreateDasboardDto) {
    return 'This action adds a new dasboard';
  }

  findAll() {
    return `This action returns all dasboard`;
  }

  findOne(id: number) {
    return `This action returns a #${id} dasboard`;
  }

  update(id: number, updateDasboardDto: UpdateDasboardDto) {
    return `This action updates a #${id} dasboard`;
  }

  remove(id: number) {
    return `This action removes a #${id} dasboard`;
  }
}
